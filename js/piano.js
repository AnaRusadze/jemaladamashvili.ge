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

  // ── modelled sound (stands in until the recordings have loaded) ──
  // Each note: two strings tuned a hair apart (the slow beating gives the living, "chorused" tone), with
  // slightly stretched overtones like real steel strings (inharmonicity), struck by a felt hammer an eighth
  // of the way along (which sets how loud each overtone is). Overtones die away faster the higher they are,
  // first quickly then slowly (the piano's two-stage decay). A soft hammer knock starts the note, the
  // soundboard warms the lows, and a small room adds its echo. Letting go drops the damper on the string.
  let roomIn = null;
  let noise = null;
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      // soundboard: a little warmth around 250 Hz, less glare up top
      const board = ctx.createBiquadFilter();
      board.type = 'peaking'; board.frequency.value = 250; board.Q.value = 0.8; board.gain.value = 1;
      const shelf = ctx.createBiquadFilter();
      shelf.type = 'highshelf'; shelf.frequency.value = 6000; shelf.gain.value = -2;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 3;
      master.connect(board).connect(shelf).connect(comp).connect(ctx.destination);
      // a small room: 1.8 s of decaying, darkening noise as an impulse response
      const len = Math.round(ctx.sampleRate * 1.8);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        let lp = 0;
        for (let k = 0; k < len; k++) {
          lp += 0.25 * ((Math.random() * 2 - 1) - lp);
          d[k] = lp * Math.pow(1 - k / len, 2.4);
        }
      }
      const room = ctx.createConvolver();
      room.buffer = ir;
      const wet = ctx.createGain();
      wet.gain.value = 0.12;
      roomIn = ctx.createGain();
      roomIn.connect(room).connect(wet).connect(master);
      // hammer knock: a short burst of noise, filtered per note
      noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.08), ctx.sampleRate);
      const n = noise.getChannelData(0);
      for (let k = 0; k < n.length; k++) n[k] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // ── recorded piano: a Steinway grand, one recorded note every major third (assets/piano/<midi>.m4a,
  // from the University of Iowa Musical Instrument Samples, free to use without restriction). Each key
  // plays the nearest recording, retuned by at most two semitones, as sample players do. They load on the
  // first touch; until they arrive the modelled sound below stands in.
  const RECORDED = [24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92, 96, 100, 104, 108];
  const buffers = new Map();
  let loading = null;
  function loadSamples(ac) {
    if (loading) return loading;
    loading = Promise.all(RECORDED.map((m) => fetch(`assets/piano/${m}.m4a`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((b) => new Promise((ok, no) => ac.decodeAudioData(b, ok, no)))
      .then((buf) => buffers.set(m, buf))
      .catch(() => { /* that note falls back to its neighbours or the modelled sound */ })));
    return loading;
  }

  function play(midi) {
    if (muted) return null;
    const ac = audio();
    if (!ac) return null;
    loadSamples(ac);
    let best = null;
    for (const m of buffers.keys()) if (best === null || Math.abs(m - midi) < Math.abs(best - midi)) best = m;
    if (best === null || Math.abs(best - midi) > 4) return synth(midi);
    const t = ac.currentTime + 0.003;
    const src = ac.createBufferSource();
    src.buffer = buffers.get(best);
    src.playbackRate.value = Math.pow(2, (midi - best) / 12);
    const note = ac.createGain();
    note.gain.value = 0.9;
    src.connect(note);
    note.connect(master);
    note.connect(roomIn);
    src.start(t);
    return { note, oscs: [src], midi };
  }

  function synth(midi, velocity = 0.75) {
    const ac = ctx;
    const f0 = 440 * Math.pow(2, (midi - 69) / 12);
    const t = ac.currentTime + 0.005;
    const T = Math.min(9, Math.max(0.7, 7 * Math.pow(110 / f0, 0.55))); // ring time: long in the bass
    const B = 0.0001 * Math.pow(2, (midi - 21) / 16);                   // string stiffness
    const partials = Math.max(3, Math.min(14, Math.floor(7000 / f0)));
    const level = 0.12 + 0.12 * velocity;

    const note = ac.createGain();       // the damper acts here
    note.gain.value = 1;
    note.connect(master);
    note.connect(roomIn);

    const oscs = [];
    const strings = [-1, 1];
    const spread = midi < 40 ? 0.9 : 0.5; // cents apart
    for (const side of strings) {
      for (let n = 1; n <= partials; n++) {
        const fn = n * f0 * Math.sqrt(1 + B * n * n) * Math.pow(2, (side * spread) / 1200);
        if (fn > 16000) break;
        // hammer at 1/8 of the string; harder playing keeps more of the bright overtones
        const amp = Math.abs(Math.sin((Math.PI * n) / 8)) / Math.pow(n, 1.15) * Math.exp(-(n - 1) * (1 - velocity) * 0.35) + 0.0005;
        const tauSlow = T / (1 + 0.35 * (n - 1));
        const tauFast = tauSlow * 0.12;
        const g = ac.createGain();
        const peak = level * amp / strings.length;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.003);
        g.gain.setTargetAtTime(peak * 0.35, t + 0.003, tauFast);         // prompt sound
        g.gain.setTargetAtTime(0, t + 0.003 + tauFast * 2, tauSlow);     // aftersound
        const o = ac.createOscillator();
        o.frequency.value = fn;
        o.connect(g).connect(note);
        o.start(t);
        o.stop(t + Math.min(12, tauSlow * 7 + 0.5));
        oscs.push(o);
      }
    }
    // the felt hammer's knock
    const knock = ac.createBufferSource();
    knock.buffer = noise;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = Math.min(3500, f0 * 3); bp.Q.value = 1.2;
    const kg = ac.createGain();
    kg.gain.setValueAtTime(0, t);
    kg.gain.linearRampToValueAtTime(0.05 * velocity, t + 0.002);
    kg.gain.setTargetAtTime(0, t + 0.002, 0.012);
    knock.connect(bp).connect(kg).connect(note);
    knock.start(t);
    return { note, oscs, midi };
  }

  // Letting go: the damper settles on the string (the top octave and a half has no dampers, as on a real
  // piano, so those notes ring on).
  function damp(voice) {
    if (!voice || voice.midi > 88) return;
    const t = ctx.currentTime;
    voice.note.gain.cancelScheduledValues(t);
    voice.note.gain.setValueAtTime(voice.note.gain.value, t);
    voice.note.gain.setTargetAtTime(0, t, 0.09);
    voice.oscs.forEach((o) => { try { o.stop(t + 0.8); } catch (_) { /* already stopped */ } });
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
  let voice = null;
  function press(key) {
    if (!key || key === last) return;
    if (last) { last.classList.remove('down'); front(last, false); damp(voice); }
    last = key;
    key.classList.add('down');
    front(key, true);
    voice = play(+key.dataset.midi);
  }
  function release() {
    down = false;
    if (last) { last.classList.remove('down'); front(last, false); damp(voice); }
    last = null;
    voice = null;
  }
  // Start fetching the recordings as soon as a pointer comes near the keys.
  kb.addEventListener('pointerenter', () => { const ac = audio(); if (ac) loadSamples(ac); }, { once: true });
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
