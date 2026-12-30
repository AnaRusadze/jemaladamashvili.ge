// Light / dark switch in the header (colours: js/theme-boot.js).
(function () {
  const btn = document.querySelector('.scheme-btn');
  function render() {
    const dark = Theme.scheme === 'dark';
    btn.setAttribute('aria-pressed', String(dark));
    btn.title = I18n.t('themeLabel');
  }
  btn.addEventListener('click', () => { Theme.toggle(); render(); });
  document.addEventListener('themechange', render);
  I18n.onChange(render);
  render();
})();
