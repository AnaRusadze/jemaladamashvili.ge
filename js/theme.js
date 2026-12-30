// Light / dark switch in the header (colours: js/theme-boot.js).
(function () {
  const btn = document.querySelector('.scheme-btn');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  function render() {
    btn.setAttribute('aria-pressed', String(Theme.scheme === 'dark'));
    btn.title = I18n.t('themeLabel');
  }
  btn.addEventListener('click', () => {
    // Cross-fade the whole page between the two colour sets where the browser can.
    if (document.startViewTransition && !still.matches) {
      const t = document.startViewTransition(() => Theme.toggle());
      t.ready.catch(() => {}); // a second quick tap skips the fade; the colours still switch
    } else Theme.toggle();
    render();
  });
  document.addEventListener('themechange', render);
  I18n.onChange(render);
  render();
})();
