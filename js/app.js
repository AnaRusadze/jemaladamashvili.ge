// One long page: every tab's section stacked in menu order, so scrolling moves from one to the next.
// The menu scrolls to a section, and the tab of the section on screen lights up as you scroll.
// Also: mobile menu, language button.
(function () {
  const nav = document.getElementById('nav');
  const menuBtn = document.querySelector('.menu-btn');
  const main = document.querySelector('main');

  // Sections in menu order; tabs hidden in /admin are left out of the scroll too.
  const listed = Pages.menu.filter((m) => m.show !== false).map((m) => m.page);
  const sections = listed.map((name) => document.getElementById(`page-${name}`)).filter(Boolean);
  document.querySelectorAll('.page').forEach((p) => { p.hidden = !sections.includes(p); });
  sections.forEach((s) => main.appendChild(s));

  let current = null;
  function setCurrent(name) {
    if (name === current) return;
    current = name;
    document.documentElement.dataset.page = name;
    document.querySelectorAll('[data-route]').forEach((a) => {
      if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (location.hash.slice(1) !== name) history.replaceState(null, '', `#${name}`);
    if (name === 'scores') Flipbook.show();
    else Flipbook.hide();
  }

  // The section on screen is the last one whose top has passed a line a third of the way down.
  let spyTimer = 0;
  function spy() {
    if (Date.now() < spyTimer) return; // a menu jump is still gliding there
    const line = window.innerHeight / 3;
    let active = sections[0];
    for (const s of sections) if (s.getBoundingClientRect().top <= line) active = s;
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) active = sections[sections.length - 1];
    setCurrent(active.dataset.page);
  }

  function go(name, smooth) {
    const s = document.getElementById(`page-${name}`);
    if (!s || s.hidden) return;
    nav.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
    setCurrent(name);
    spyTimer = Date.now() + (smooth ? 900 : 100);
    s.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', block: 'start' });
  }

  // Menu links and in-page links (#music, #scores ...) glide to their section.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const name = a.getAttribute('href').slice(1);
    if (!document.getElementById(`page-${name}`)) return;
    e.preventDefault();
    go(name, true);
  });
  window.addEventListener('hashchange', () => go(location.hash.slice(1), true));
  window.addEventListener('scroll', spy, { passive: true });

  menuBtn.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  document.querySelector('.lang-btn').addEventListener('click', () => I18n.toggle());

  I18n.apply();
  Videos.render();

  // Music page: chips jump to a category and light up while that category is on screen.
  const chips = [...document.querySelectorAll('#music-chips .chip')];
  const mark = (id) => chips.forEach((c) => c.setAttribute('aria-current', String(c.dataset.target === id)));
  chips.forEach((chip) => chip.addEventListener('click', () => {
    // Land just below the sticky chip bar, whatever its height (it wraps on phones).
    // Use where the bar sits once stuck (its CSS top + its height), not where it is right now.
    const toolbar = document.querySelector('.music-toolbar');
    const bar = parseFloat(getComputedStyle(toolbar).top) + toolbar.offsetHeight;
    const top = document.getElementById(chip.dataset.target).getBoundingClientRect().top;
    window.scrollTo({ top: window.scrollY + top - bar - 16 });
    mark(chip.dataset.target);
  }));
  // The active category is the last one whose heading has passed under the sticky chips.
  function markFromScroll() {
    if (!chips.length || document.getElementById('page-music').hidden) return;
    const toolbar = document.querySelector('.music-toolbar');
    const line = parseFloat(getComputedStyle(toolbar).top) + toolbar.offsetHeight + 40;
    let active = chips[0].dataset.target;
    for (const c of chips) if (document.getElementById(c.dataset.target).getBoundingClientRect().top <= line) active = c.dataset.target;
    // At the very bottom the last category may never reach the line: pick it anyway.
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) active = chips[chips.length - 1].dataset.target;
    mark(active);
  }
  window.addEventListener('scroll', markFromScroll, { passive: true });
  if (chips.length) mark(chips[0].dataset.target);
  // Start where the address points (#scores ...), else at the top.
  const start = location.hash.slice(1);
  // The browser's own scroll memory would fight this, and pictures loading above can push the section
  // down, so land again once everything has loaded.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (sections.some((s) => s.dataset.page === start)) {
    requestAnimationFrame(() => go(start, false));
    window.addEventListener('load', () => { if (current === start) go(start, false); }, { once: true });
  } else spy();
})();
