// Sheet music on the piano's music desk (index.html #page-scores).
// Closed books stand stacked on the desk: the chosen one in front, the others peeking out behind it. Tap
// one behind (or swipe) to bring it forward, tap the front one to open it. The open book is a page-flip
// book (StPageFlip, vendor/page-flip.browser.js, MIT) in the centre of the desk; its contents (სარჩევი)
// float beside it and list the songs, each jumping to its first page. Books come from data/scores.json.
(function () {
  const $ = (id) => document.getElementById(id);
  const stage = $('flipbook-stage');
  const host = $('flipbook');
  const viewer = $('viewer');
  const covers = $('covers');
  const tocList = $('toc-list');
  const toc = $('toc');
  const tocToggle = $('toc-toggle');
  const controls = $('flip-controls');
  const caption = $('desk-caption');
  const hint = $('desk-hint');
  const prevBtn = $('flip-prev');
  const nextBtn = $('flip-next');
  const pageInput = $('flip-page');
  const totalEl = $('flip-total');

  const books = (window.SCORES && SCORES.books) || [];
  const PRELOAD = 4; // pages either side of the current one that get their image loaded

  let chosen = 0;       // book shown on the desk while closed
  let current = null;   // open book
  let pages = [];
  let aspect = 1088 / 1600;
  let book = null;
  let nodes = [];
  let visible = false;
  let index = 0;
  let resizeTimer;

  const L = (o) => (o && (o[I18n.lang] || o.ka)) || '';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // The editor stores uploads as "/assets/..."; the site lives in a sub-folder, so make paths relative.
  const srcOf = (p) => String((p && p.src) || '').replace(/^\/+/, '');
  const quote = (t) => (I18n.lang === 'ka' ? `„${t}“` : `“${t}”`);

  // Songs of a book as page ranges: "from" is the first page, "to" the last (empty = up to the next song).
  function songsOf(b) {
    const list = (b.songs || []).filter((s) => s.from >= 1 && s.from <= b.pages.length).sort((x, y) => x.from - y.from);
    return list.map((s, i) => {
      const next = list[i + 1] ? list[i + 1].from - 1 : b.pages.length;
      return { song: s, from: s.from, to: Math.min(b.pages.length, Math.max(s.from, s.to || next)) };
    });
  }

  // ── closed books, stacked ──
  function renderCovers() {
    covers.replaceChildren(...books.map((b, i) => {
      const el = document.createElement('button');
      el.className = 'closed-book';
      el.dataset.i = i;
      el.innerHTML = `<img src="${esc(srcOf(b.pages[0]))}" alt=""><span class="closed-book-spine" aria-hidden="true"></span>`;
      el.addEventListener('click', () => (i === chosen ? openBook(i) : choose(i)));
      return el;
    }));
    layoutCovers();
  }

  // Front book in the middle; the others alternate behind it to the left and right, smaller and darker.
  function layoutCovers() {
    const n = books.length;
    [...covers.children].forEach((el) => {
      const i = +el.dataset.i;
      const d = (i - chosen + n) % n; // 0 = front
      const side = d % 2 ? -1 : 1;
      const step = Math.ceil(d / 2);
      // a tidy, upright row: equal steps, same height, same shade for every book behind
      el.style.setProperty('--x', d ? `${side * step * 22}%` : '0%');
      el.style.setProperty('--s', d ? '0.92' : '1');
      el.style.setProperty('--r', '0deg');
      el.style.setProperty('--b', d ? '0.82' : '1');
      el.style.zIndex = String(n - d);
      el.classList.toggle('front', d === 0);
      el.setAttribute('aria-label', `${I18n.t(d ? 'scores.choose' : 'scores.open')}: ${L(books[i].title)}`);
      el.tabIndex = 0;
    });
  }

  function choose(i) {
    chosen = (i + books.length) % books.length;
    layoutCovers();
    renderCaption();
  }

  // Swipe sideways over the stack to bring the next book forward.
  let swipe = null;
  covers.addEventListener('touchstart', (e) => { const t = e.touches[0]; swipe = { x: t.clientX, y: t.clientY }; }, { passive: true });
  covers.addEventListener('touchend', (e) => {
    if (!swipe) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipe.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(t.clientY - swipe.y)) choose(chosen + (dx < 0 ? 1 : -1));
    swipe = null;
  });

  // ── text under the piano ──
  function songAt(i) {
    if (!current) return null;
    const p = i + 1; // page number in the book
    // In a two-page spread the right-hand page counts too.
    const span = book && book.getOrientation() === 'landscape' ? 1 : 0;
    let hit = null;
    for (const s of songsOf(current)) if (s.from <= p + span && s.to >= p) { hit = s; if (s.from >= p) break; }
    return hit;
  }

  function renderCaption() {
    if (!current) {
      const b = books[chosen];
      caption.innerHTML = b
        ? `<strong>${esc(L(b.title))}</strong> <span>${chosen + 1} / ${books.length}</span>`
        : esc(I18n.t('scores.empty'));
      if (hint) hint.textContent = I18n.t('scores.chooseHint');
      return;
    }
    const s = songAt(index);
    caption.innerHTML = `<strong>${esc(s ? L(s.song.title) : L(current.title))}</strong>` +
      (s ? ` <span>${esc(quote(L(current.title)))}, ${esc(I18n.t('scores.pagesShort'))} ${s.from === s.to ? s.from : `${s.from}–${s.to}`}</span>` : '');
    if (hint) hint.textContent = I18n.t('scores.hint');
    [...tocList.children].forEach((li) => li.firstElementChild.setAttribute('aria-current', String(!!s && +li.dataset.from === s.from)));
  }

  // ── contents ──
  function renderToc() {
    const list = current ? songsOf(current) : [];
    viewer.classList.toggle('no-toc', !list.length);
    tocToggle.hidden = !list.length;
    tocList.replaceChildren(...list.map((s) => {
      const li = document.createElement('li');
      li.dataset.from = s.from;
      li.innerHTML = `<button type="button"><span class="toc-name">${esc(L(s.song.title))}${s.song.note ? ` <em>${esc(L(s.song.note))}</em>` : ''}</span><span class="toc-dots" aria-hidden="true"></span><span class="toc-page">${s.from}</span></button>`;
      li.firstElementChild.addEventListener('click', () => {
        if (book) book.flip(s.from - 1);
        if (!tocFits()) setToc(false);
      });
      return li;
    }));
  }

  function setToc(open) {
    toc.classList.toggle('open', open);
    tocToggle.setAttribute('aria-expanded', String(open));
  }
  // Contents start open when they fit beside the book without covering it.
  function tocFits() {
    const desk = $('desk').getBoundingClientRect();
    const bookEl = host.querySelector('.stf__parent') || host;
    const b = bookEl.getBoundingClientRect();
    return b.width > 0 && (b.left - desk.left) >= toc.offsetWidth + 24;
  }
  tocToggle.addEventListener('click', () => setToc(!toc.classList.contains('open')));

  // ── open / close ──
  function openBook(i) {
    current = books[i];
    chosen = i;
    index = 0;
    covers.hidden = true;
    viewer.hidden = false;
    controls.hidden = false;
    setToc(false);
    renderToc();
    renderCaption();
    init(true);
    setTimeout(() => { if (current && tocFits()) setToc(true); }, 700);
  }

  function closeBook() {
    destroy();
    current = null;
    viewer.hidden = true;
    controls.hidden = true;
    covers.hidden = false;
    host.replaceChildren();
    renderCaption();
    layoutCovers();
  }
  $('book-close').addEventListener('click', closeBook);

  // ── page-flip book ──
  function buildPages() {
    return pages.map((p, i) => {
      const el = document.createElement('div');
      el.className = 'score-page';
      if (i === 0 || i === pages.length - 1) el.dataset.density = 'hard'; // stiff covers
      const img = document.createElement('img');
      img.dataset.src = srcOf(p);
      img.alt = `${I18n.t('scores.page')} ${i + 1}`;
      img.decoding = 'async';
      el.appendChild(img);
      const shade = document.createElement('div');
      shade.className = 'page-shade';
      el.appendChild(shade);
      if (i > 0) {
        const num = document.createElement('div');
        num.className = 'page-num';
        num.textContent = i + 1;
        el.appendChild(num);
      }
      return el;
    });
  }

  function loadAround(i) {
    nodes.forEach((el, n) => {
      if (Math.abs(n - i) > PRELOAD) return;
      const img = el.querySelector('img[data-src]');
      if (img) { img.src = img.dataset.src; img.removeAttribute('data-src'); }
    });
  }

  function sizeLimits() {
    const fs = document.fullscreenElement === stage || stage.classList.contains('fake-fs');
    // The open book fills the same fixed area the closed books stand in (the stage's 50px top is for the
    // contents and full-screen buttons), so opening and closing never moves the piano.
    const desk = document.getElementById('desk').clientHeight;
    const maxH = fs ? window.innerHeight - 40
      : Math.max(240, Math.min(desk - 52, Math.round((window.innerWidth - 16) / aspect)));
    return { maxH, maxW: Math.round(maxH * aspect) };
  }

  function init(opening) {
    try { build(opening); } catch (err) { console.error('Flip-book:', err); }
  }

  function build(opening) {
    destroy();
    if (!current || !visible) return;
    pages = current.pages;
    // Pages uploaded through /admin may have no size: assume the scanned books' 1088×1600.
    aspect = pages[0].w && pages[0].h ? pages[0].w / pages[0].h : 1088 / 1600;
    const mount = document.createElement('div');
    host.replaceChildren(mount);
    nodes = buildPages();
    const { maxH, maxW } = sizeLimits();
    // Room for a two-page spread, centred; phones show one page at a time, so one page's width (a wider
    // box would make the book reserve more height than the page and push it under the keys).
    const fsNow = document.fullscreenElement === stage || stage.classList.contains('fake-fs');
    host.style.maxWidth = (window.innerWidth < 720 && !fsNow ? maxW : maxW * 2) + 'px';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    book = new St.PageFlip(mount, {
      width: 600,
      height: Math.round(600 / aspect),
      size: 'stretch',
      minWidth: 200,
      maxWidth: maxW,
      minHeight: Math.round(200 / aspect),
      maxHeight: maxH,
      showCover: true,
      usePortrait: true,
      drawShadow: true,
      maxShadowOpacity: 0.45,
      flippingTime: reduced ? 1 : 850,
      mobileScrollSupport: true,
      startPage: index,
      autoSize: true,
    });
    book.loadFromHTML(nodes);
    totalEl.textContent = pages.length;
    pageInput.max = pages.length;
    book.on('flip', (e) => { index = e.data; update(); });
    book.on('changeOrientation', update);
    update();
    // Opening: the cover lifts, like opening a real book.
    if (opening && index === 0 && pages.length > 1) setTimeout(() => book && book.flipNext(), reduced ? 0 : 450);
  }

  function update() {
    if (!book) return;
    index = book.getCurrentPageIndex();
    pageInput.value = index + 1;
    const landscape = book.getOrientation() === 'landscape';
    prevBtn.disabled = index <= 0;
    nextBtn.disabled = index >= pages.length - 1 - (landscape && index > 0 ? 1 : 0);
    loadAround(index);
    // Shade toward the spine: left pages get it on the right edge and vice versa.
    nodes.forEach((el, n) => {
      el.classList.toggle('--left', landscape && n % 2 === 1);
      el.classList.toggle('--right', landscape && n % 2 === 0 && n > 0);
    });
    renderCaption();
  }

  function destroy() {
    if (book) { try { book.destroy(); } catch (e) {} book = null; }
  }

  prevBtn.addEventListener('click', () => book && book.flipPrev());
  nextBtn.addEventListener('click', () => book && book.flipNext());
  pageInput.addEventListener('change', () => {
    const n = Math.min(pages.length, Math.max(1, parseInt(pageInput.value, 10) || 1));
    if (book) book.flip(n - 1);
  });

  document.addEventListener('keydown', (e) => {
    if (!visible || e.target.closest('input, textarea')) return;
    if (!book) {
      if (e.key === 'ArrowRight') choose(chosen + 1);
      if (e.key === 'ArrowLeft') choose(chosen - 1);
      return;
    }
    if (e.key === 'Escape' && stage.classList.contains('fake-fs')) setFakeFs(false);
    if (e.key === 'ArrowRight') { book.flipNext(); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { book.flipPrev(); e.preventDefault(); }
    if (e.key === 'Escape' && toc.classList.contains('open')) setToc(false);
  });

  // A sideways swipe over the book turns the page; it must not also scroll the page. Phones let a swipe
  // with a little vertical drift scroll (and fling) the page, so once a touch is clearly sideways, keep
  // the page still until the finger lifts. Up-and-down swipes still scroll as usual.
  let touch = null;
  stage.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    touch = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, dir: '' } : null;
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (!touch) return;
    const t = e.touches[0];
    const dx = Math.abs(t.clientX - touch.x);
    const dy = Math.abs(t.clientY - touch.y);
    if (!touch.dir && dx + dy > 6) touch.dir = dx > dy ? 'x' : 'y';
    if (touch.dir === 'x' && e.cancelable) e.preventDefault();
  }, { passive: false });
  stage.addEventListener('touchend', () => { touch = null; });
  stage.addEventListener('touchcancel', () => { touch = null; });

  // Full screen: the real thing where the browser allows it; iPhones don't for a page element, so there
  // the book fills the window instead.
  // The stage moves to <body> meanwhile: on phones the content panel is frosted glass, and that would
  // keep a fixed-position element inside it instead of over the whole screen.
  const stageHome = document.createComment('flipbook-stage');
  function setFakeFs(on) {
    if (on && !stage.classList.contains('fake-fs')) { stage.before(stageHome); document.body.appendChild(stage); }
    if (!on && stage.classList.contains('fake-fs')) stageHome.replaceWith(stage);
    stage.classList.toggle('fake-fs', on);
    document.documentElement.classList.toggle('no-scroll', on);
    if (visible && current) init();
  }
  $('flip-fs').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (stage.classList.contains('fake-fs')) setFakeFs(false);
    else if (stage.requestFullscreen && document.fullscreenEnabled) {
      // Some browsers refuse or never answer (embedded views): then fill the window instead.
      const fallback = setTimeout(() => { if (!document.fullscreenElement) setFakeFs(true); }, 700);
      stage.requestFullscreen().catch(() => { clearTimeout(fallback); setFakeFs(true); });
    }
    else setFakeFs(true);
  });
  document.addEventListener('fullscreenchange', () => {
    stage.classList.toggle('is-fs', document.fullscreenElement === stage);
    if (visible && current) init();
  });
  // Rebuild so the book fits a new window size, but not for the small height changes phones make while
  // scrolling (the address bar showing and hiding): rebuilding then made the page jump and flicker.
  let lastW = window.innerWidth;
  let lastH = window.innerHeight;
  window.addEventListener('resize', () => {
    if (!visible) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w === lastW && Math.abs(h - lastH) < 160 && !document.fullscreenElement) return;
    lastW = w;
    lastH = h;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (current) init(); }, 250);
  });
  I18n.onChange(() => { renderCovers(); renderToc(); renderCaption(); });

  renderCovers();
  renderCaption();

  window.Flipbook = {
    show() {
      visible = true;
      if (current && !book) requestAnimationFrame(() => init());
    },
    hide() { visible = false; if (stage.classList.contains('fake-fs')) setFakeFs(false); },
  };
})();
