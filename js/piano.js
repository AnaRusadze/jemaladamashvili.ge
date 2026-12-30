// The piano keyboard on the Sheet music page plays (a small built-in piano sound, no files to load).
// Slide a finger or the mouse across it for a glissando. The speaker button mutes it; the choice is
// remembered in this browser ("pianoMuted").
(function () {
  const kb = document.getElementById('keyboard');
  const btn = document.getElementById('sound-btn');
  const fronts = document.getElementById('key-fronts');
  if (!kb || !btn) return;

  let muted = false;
  try { muted = localStorage.getItem('pianoMuted') === '1'; } catch (e) {}
  let ctx = null;
  let master = null;

  function renderBtn() {
    btn.setAttribute('aria-pressed', String(muted));
    const label = I18n.t(muted ? 'scores.unmute' : 'scores.mute');
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }
  btn.addEventListener('click', () => {
    muted = !muted;
    try { localStorage.setItem('pianoMuted', muted ? '1' : '0'); } catch (e) {}
    renderBtn();
  });
  I18n.onChange(renderBtn);
  renderBtn();

  // ── keys: as many octaves as fit, starting from C ──
  const WHITE = [0, 2, 4, 5, 7, 9, 11];   // semitones of C D E F G A B
  const BLACK_AFTER = [0, 1, 3, 4, 5];    // white keys followed by a black key
  function build() {
    const w = kb.clientWidth || 360;
    const per = w < 600 ? 21 : 23;        // a real white key is about 23 mm wide: up to all 52 of them
    const whites = Math.max(14, Math.min(52, Math.round(w / per)));
    const startOctave = whites >= 42 ? 1 : whites > 28 ? 2 : 3; // keep the keyboard around middle C
    kb.style.setProperty('--whites', whites);
    // Real proportions: the visible part of a white key is about 3.6 times its width.
    kb.closest('.piano-case')?.style.setProperty('--kbh', `${Math.round((w / whites) * 3.6)}px`);
    const keys = [];
    for (let i = 0; i < whites; i++) {
      const oct = startOctave + Math.floor(i / 7);
      const step = i % 7;
      const midi = 12 * (oct + 1) + WHITE[step];
      keys.push(`<span class="wkey" data-midi="${midi}" style="--i:${i}"></span>`);
      if (BLACK_AFTER.includes(step) && i < whites - 1) {
        keys.push(`<span class="bkey" data-midi="${midi + 1}" style="--i:${i}"></span>`);
      }
    }
    kb.innerHTML = keys.join('');
    // The front edges of the white keys, facing the player, below the receding key tops.
    if (fronts) {
      fronts.style.setProperty('--whites', whites);
      fronts.innerHTML = Array.from({ length: whites }, (_, i) => `<span style="--i:${i}"></span>`).join('');
    }
  }

  // ── sound: a few harmonics with a quick attack and a long, darkening decay ──
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.35;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function play(midi) {
    if (muted) return;
    const ac = audio();
    if (!ac) return;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const t = ac.currentTime;
    const len = 1.2 + 2.6 * Math.max(0, (84 - midi) / 48); // low notes ring longer
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(12000, f * 9), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, f * 2), t + len);
    const env = ac.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.9, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.35, t + 0.25);
    env.gain.exponentialRampToValueAtTime(0.0001, t + len);
    filter.connect(env).connect(master);
    [[1, 'triangle', 0.6], [2, 'sine', 0.3], [3, 'sine', 0.12], [4.01, 'sine', 0.06]].forEach(([h, type, g]) => {
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.value = f * h;
      o.detune.value = (Math.random() - 0.5) * 4;
      const gain = ac.createGain();
      gain.gain.value = g;
      o.connect(gain).connect(filter);
      o.start(t);
      o.stop(t + len + 0.05);
    });
  }

  // ── playing: press, and slide across keys ──
  let down = false;
  let last = null;
  function keyAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return el && el.closest && el.closest('#keyboard .wkey, #keyboard .bkey');
  }
  function front(key, on) {
    if (!fronts || !key.classList.contains('wkey')) return;
    const i = [...kb.querySelectorAll('.wkey')].indexOf(key);
    fronts.children[i]?.classList.toggle('down', on);
  }
  function press(key) {
    if (!key || key === last) return;
    if (last) { last.classList.remove('down'); front(last, false); }
    last = key;
    key.classList.add('down');
    front(key, true);
    play(+key.dataset.midi);
  }
  function release() {
    down = false;
    if (last) { last.classList.remove('down'); front(last, false); }
    last = null;
  }
  kb.addEventListener('pointerdown', (e) => {
    down = true;
    press(keyAt(e.clientX, e.clientY));
    if (e.pointerType === 'mouse') e.preventDefault();
  });
  kb.addEventListener('pointermove', (e) => { if (down) press(keyAt(e.clientX, e.clientY)); });
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  kb.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') release(); });

  build();
  let w = kb.clientWidth;
  new ResizeObserver(() => { if (Math.abs(kb.clientWidth - w) > 20) { w = kb.clientWidth; build(); } }).observe(kb);
})();
