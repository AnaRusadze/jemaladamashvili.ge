// Sheet music on the piano's music desk (index.html #page-scores).
// Closed books stand on the desk: swipe (or use the arrows) to choose one, tap it to open. The open book
// is a page-flip book (StPageFlip, vendor/page-flip.browser.js, MIT); its contents (სარჩევი) list the
// songs, each jumping to its first page. Books and songs come from data/scores.json (/admin).
(function () {
  const $ = (id) => document.getElementById(id);
  const stage = $('flipbook-stage');
  const host = $('flipbook');
  const viewer = $('viewer');
  const covers = $('covers');
  const track = $('covers-track');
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
  const desktopToc = () => window.matchMedia('(min-width: 900px)').matches;

  // Songs of a book as page ranges: "from" is the first page, "to" the last (empty = up to the next song).
  function songsOf(b) {
    const list = (b.songs || []).filter((s) => s.from >= 1 && s.from <= b.pages.length).sort((x, y) => x.from - y.from);
    return list.map((s, i) => {
      const next = list[i + 1] ? list[i + 1].from - 1 : b.pages.length;
      return { song: s, from: s.from, to: Math.min(b.pages.length, Math.max(s.from, s.to || next)) };
    });
  }

  // ── closed books: a swipeable row of covers ──
  function renderCovers() {
    track.replaceChildren(...books.map((b, i) => {
      const el = document.createElement('div');
      el.className = 'cover-slide';
      el.setAttribute('role', 'group');
      el.innerHTML = `
        <button class="closed-book" aria-label="${esc(I18n.t('scores.open'))}: ${esc(L(b.title))}">
          <img src="${esc(srcOf(b.pages[0]))}" alt="" ${i > 1 ? 'loading="lazy"' : ''}>
          <span class="closed-book-spine" aria-hidden="true"></span>
        </button>`;
      el.querySelector('button').addEventListener('click', () => openBook(i));
      return el;
    }));
    covers.classList.toggle('single', books.length < 2);
    requestAnimationFrame(() => scrollToCover(chosen, 'instant'));
  }

  function scrollToCover(i, behavior = 'smooth') {
    const slide = track.children[i];
    if (slide) track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior });
  }

  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (i !== chosen && books[i]) { chosen = i; renderCaption(); }
  }, { passive: true });
  $('cover-prev').addEventListener('click', () => scrollToCover(Math.max(0, chosen - 1)));
  $('cover-next').addEventListener('click', () => scrollToCover(Math.min(books.length - 1, chosen + 1)));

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
      hint.textContent = I18n.t('scores.chooseHint');
      return;
    }
    const s = songAt(index);
    caption.innerHTML = `<strong>${esc(s ? L(s.song.title) : L(current.title))}</strong>` +
      (s ? ` <span>${esc(quote(L(current.title)))}, ${esc(I18n.t('scores.pagesShort'))} ${s.from === s.to ? s.from : `${s.from}–${s.to}`}</span>` : '');
    hint.textContent = I18n.t('scores.hint');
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
        if (!desktopToc()) setToc(false);
      });
      return li;
    }));
  }

  function setToc(open) {
    toc.classList.toggle('open', open);
    tocToggle.setAttribute('aria-expanded', String(open));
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
    $('piano').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeBook() {
    destroy();
    current = null;
    viewer.hidden = true;
    controls.hidden = true;
    covers.hidden = false;
    host.replaceChildren();
    renderCaption();
    requestAnimationFrame(() => scrollToCover(chosen, 'instant'));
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
    const fs = document.fullscreenElement === stage;
    const maxH = Math.max(300, window.innerHeight - (fs ? 40 : 230));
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
    host.style.maxWidth = maxW * 2 + 'px'; // room for a two-page spread, centred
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
      if (e.key === 'ArrowRight') scrollToCover(Math.min(books.length - 1, chosen + 1));
      if (e.key === 'ArrowLeft') scrollToCover(Math.max(0, chosen - 1));
      return;
    }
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

  $('flip-fs').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else stage.requestFullscreen?.();
  });
  document.addEventListener('fullscreenchange', () => { if (visible && current) init(); });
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
    resizeTimer = setTimeout(() => { if (current) init(); else scrollToCover(chosen, 'instant'); }, 250);
  });
  I18n.onChange(() => { renderCovers(); renderToc(); renderCaption(); });

  renderCovers();
  renderCaption();

  window.Flipbook = {
    show() {
      visible = true;
      if (current && !book) requestAnimationFrame(() => init());
      else requestAnimationFrame(() => scrollToCover(chosen, 'instant'));
    },
    hide() { visible = false; },
  };
})();
