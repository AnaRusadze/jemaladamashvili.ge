// Animations (styles in css/styles.css, "Motion"). Nothing here runs for visitors who ask their device
// for reduced motion, and the CSS only hides things while <html> has the "motion" class this file sets,
// so if this file fails to load everything is simply shown.
(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  root.classList.add('motion');

  // ── 1. Music notes drifting up behind the home page hero ──
  const hero = document.querySelector('#page-home .hero');
  if (hero) {
    const layer = document.createElement('div');
    layer.className = 'note-drift';
    layer.setAttribute('aria-hidden', 'true');
    const GLYPHS = ['♪', '♫', '♩', '♬'];
    for (let i = 0; i < 9; i++) {
      const n = document.createElement('span');
      n.textContent = GLYPHS[i % GLYPHS.length];
      n.style.left = `${4 + ((i * 37) % 92)}%`;
      n.style.fontSize = `${18 + ((i * 7) % 16)}px`;
      n.style.animationDuration = `${14 + ((i * 5) % 10)}s`;
      n.style.animationDelay = `${-(i * 2.3)}s`; // already mid-flight on load
      n.style.setProperty('--sway', `${(i % 2 ? 1 : -1) * (12 + (i % 3) * 8)}px`);
      layer.appendChild(n);
    }
    hero.prepend(layer);
  }

  // ── 2. The polaroid "develops" the first time it is seen in this visit ──
  const portrait = document.querySelector('#page-home .portrait');
  if (portrait) {
    try {
      if (!sessionStorage.getItem('developed')) {
        portrait.classList.add('developing');
        sessionStorage.setItem('developed', '1');
      }
    } catch (e) { portrait.classList.add('developing'); }
  }

  // ── 3 & 4. Staff lines draw in, cards rise in, as they come into view ──
  const REVEAL = '.staff-rule, .video-card, .song-card, .book-card, .gallery-item, .card, #about-honours li';
  const io = new IntersectionObserver((entries) => {
    // Cards that arrive together come in one after another.
    entries.filter((e) => e.isIntersecting).forEach((e, i) => {
      e.target.style.setProperty('--delay', `${Math.min(i, 6) * 70}ms`);
      e.target.classList.add('in');
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  const watch = (el) => { if (!el.classList.contains('in')) { el.classList.add('reveal'); io.observe(el); } };
  document.querySelectorAll(REVEAL).forEach(watch);
  // Cards are rebuilt on language change and filled in after data loads: watch new ones too.
  new MutationObserver((list) => {
    for (const m of list) for (const node of m.addedNodes) {
      if (node.nodeType !== 1) continue;
      if (node.matches(REVEAL)) watch(node);
      node.querySelectorAll?.(REVEAL).forEach(watch);
    }
  }).observe(document.querySelector('main'), { childList: true, subtree: true });

  // ── 5. Sheet music: the viewer opens like a book when a song is picked ──
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.song-card, .book-card')) return;
    setTimeout(() => {
      const book = document.getElementById('flipbook');
      if (!book) return;
      book.classList.remove('opening');
      void book.offsetWidth; // restart the animation
      book.classList.add('opening');
    }, 30);
  });

  // ── 7. Equaliser bars while a video plays ──
  const player = document.getElementById('player');
  if (player) {
    const bars = '<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>';
    document.getElementById('player-title')?.insertAdjacentHTML('beforebegin', bars);
    document.addEventListener('click', (e) => {
      const thumb = e.target.closest('.video-thumb');
      if (!thumb) return;
      document.querySelectorAll('.video-thumb.playing').forEach((t) => t.classList.remove('playing'));
      thumb.classList.add('playing');
      if (!thumb.querySelector('.eq')) thumb.querySelector('.play-badge')?.insertAdjacentHTML('beforeend', bars);
    }, true);
    player.addEventListener('close', () => {
      document.querySelectorAll('.video-thumb.playing').forEach((t) => t.classList.remove('playing'));
    });
  }
})();
