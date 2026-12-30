// Colours: one light and one dark palette (data/themes.json, edited in /admin → Design → Colours).
// Loaded in <head> so the colours are applied before the page paints.
//
// Roles in each palette:
//   bg          around the page (behind the background picture)
//   surface     the content panel, header, cards
//   accent      active tab, links, chips
//   text        body text
//   soft        highlights: staff lines, hover fills
//   heading     headings and the name            (optional; default: accent)
//   button      main buttons                      (optional; default: accent)
//   buttonText  text on main buttons              (optional; default: white or near-black)
//
// The visitor's light/dark choice is kept in localStorage "scheme"; without one the system setting is used.
(function () {
  // Used until data/themes.json has loaded once (it is then cached in localStorage "palettes").
  const FALLBACK = {
    light: { bg: '#EDE4CC', surface: '#F5F1E6', accent: '#1A8A8B', text: '#2E2A24', soft: '#95B1A8',
      heading: '#4A2230', button: '#D28C1D', buttonText: '#FFFFFF' },
    dark: { bg: '#14110F', surface: '#1E1916', accent: '#5CC3BF', text: '#E9E2D4', soft: '#3F6F6A',
      heading: '#EDC3CB', button: '#E0A43A', buttonText: '#1A1416' },
  };
  const ROLES = ['bg', 'surface', 'accent', 'text', 'soft'];
  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '');
  const valid = (t) => t && ROLES.every((k) => hex(t[k]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  // Left over from the old palette menu.
  ['theme', 'themeColors', 'themeDefault'].forEach(store.del);

  function luminance(c) {
    const n = parseInt(c.replace('#', ''), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  }
  // White when it is readable enough on a filled control (3:1), else near-black.
  const onFill = (c) => (contrast(c, '#FFFFFF') >= 3 ? '#FFFFFF' : '#1A1416');

  let palettes = FALLBACK;
  try {
    const cached = JSON.parse(store.get('palettes') || 'null');
    if (cached && valid(cached.light) && valid(cached.dark)) palettes = cached;
  } catch (e) {}

  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const saved = () => (['light', 'dark'].includes(store.get('scheme')) ? store.get('scheme') : '');
  let scheme = saved() || (media.matches ? 'dark' : 'light');

  function applyTheme(t) {
    const s = document.documentElement.style;
    for (const k of ROLES) s.setProperty(`--${k}`, t[k]);
    const button = hex(t.button) || t.accent;
    s.setProperty('--heading', hex(t.heading) || t.accent);
    s.setProperty('--button', button);
    s.setProperty('--on-button', hex(t.buttonText) || onFill(button));
    s.setProperty('--on-accent', onFill(t.accent));
    s.setProperty('--on-soft', onFill(t.soft));
    document.documentElement.dataset.scheme = luminance(t.bg) < 0.2 ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t.surface;
    document.dispatchEvent(new CustomEvent('themechange', { detail: { scheme } }));
  }
  const apply = () => applyTheme(palettes[scheme]);

  // Called by js/boot.js with the contents of data/themes.json.
  function setPalettes(data) {
    if (!data || !valid(data.light) || !valid(data.dark)) return;
    palettes = { light: data.light, dark: data.dark };
    store.set('palettes', JSON.stringify(palettes));
    apply();
  }

  function toggle() {
    scheme = scheme === 'dark' ? 'light' : 'dark';
    store.set('scheme', scheme);
    apply();
  }

  // Follow the system setting until the visitor uses the switch.
  media.addEventListener?.('change', (e) => {
    if (saved()) return;
    scheme = e.matches ? 'dark' : 'light';
    apply();
  });

  apply();
  window.Theme = { applyTheme, setPalettes, toggle, contrast, luminance, get scheme() { return scheme; } };
})();
