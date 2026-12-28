// Iron Borders - all sound is made by code, plus a spoken announcer where the device has a voice.
(function () {
  'use strict';
  const IB = window.IB;
  let ctx = null, out = null, volume = 0.6, voice = true, live = 0, lastSaid = 0;
  const last = {}, noises = new WeakMap();

  function noise(c) {
    if (!noises.has(c)) { const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noises.set(c, b); }
    return noises.get(c);
  }
  // Builds one sound out of filtered noise and simple tones
  function kit(c, dest, t0) {
    const shape = (g, t, v, len, soft) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + (soft || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + len); };
    return {
      hiss(v, len, f0, f1, o) {
        o = o || {}; const t = t0 + (o.at || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        s.buffer = noise(c); s.loop = true; f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.7;
        f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len);
        shape(g, t, v, len, o.soft); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 0.8); s.stop(t + len + 0.02);
      },
      tone(v, len, f0, f1, o) {
        o = o || {}; const t = t0 + (o.at || 0), s = c.createOscillator(), g = c.createGain();
        s.type = o.type || 'sine'; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
        shape(g, t, v, len, o.soft); s.connect(g); g.connect(dest); s.start(t); s.stop(t + len + 0.02);
      }
    };
  }
  // name: [least milliseconds between two of them, length in seconds, recipe]
  const S = {
    bullet: [45, 0.1, k => { k.hiss(0.3, 0.06, 5200, 900); k.tone(0.12, 0.05, 260, 90, { type: 'square' }); }],
    flak: [55, 0.14, k => { k.hiss(0.32, 0.09, 3400, 500); k.tone(0.2, 0.08, 190, 70, { type: 'square' }); }],
    snipe: [60, 0.5, k => { k.hiss(0.5, 0.05, 9000, 2500, { type: 'highpass' }); k.hiss(0.22, 0.42, 1600, 200, { at: 0.02 }); }],
    shell: [50, 0.4, k => { k.hiss(0.6, 0.22, 1900, 120); k.tone(0.55, 0.24, 130, 38); }],
    arty: [70, 0.7, k => { k.hiss(0.6, 0.5, 1100, 70); k.tone(0.7, 0.4, 95, 28); }],
    rocket: [70, 0.55, k => { k.hiss(0.35, 0.5, 700, 3200, { type: 'bandpass', q: 1.2, soft: 0.05 }); k.hiss(0.2, 0.12, 2400, 500); }],
    missile: [70, 0.6, k => { k.hiss(0.42, 0.55, 500, 3800, { type: 'bandpass', q: 1, soft: 0.04 }); }],
    rain: [90, 0.8, k => { k.hiss(0.25, 0.75, 3000, 500, { type: 'bandpass', q: 3, soft: 0.2 }); }],
    bomb: [90, 0.5, k => { k.tone(0.12, 0.45, 1300, 420, { soft: 0.05 }); }],
    hit: [60, 0.35, k => { k.hiss(0.45, 0.28, 1200, 90); k.tone(0.3, 0.2, 90, 35); }],
    boom: [70, 1.1, k => { k.hiss(0.8, 0.85, 1500, 55); k.tone(0.8, 0.5, 80, 24); k.hiss(0.2, 0.7, 4200, 700, { at: 0.06 }); }],
    crumble: [150, 1.7, k => { k.hiss(0.9, 1.3, 900, 50); k.tone(0.8, 0.8, 62, 22); for (let i = 1; i < 7; i++) k.hiss(0.28, 0.2, 1800 - i * 180, 160, { at: 0.12 + i * 0.13 + Math.random() * 0.05 }); }],
    nuke: [500, 4.2, k => { k.hiss(1, 3.8, 2600, 35); k.tone(1, 3, 60, 20); k.tone(0.6, 2.4, 38, 20, { at: 0.2 }); k.hiss(0.6, 2.6, 300, 60, { at: 0.5, soft: 0.6 }); }],
    siren: [2500, 2.4, k => { for (let i = 0; i < 3; i++) { k.tone(0.16, 0.42, 420, 860, { type: 'sawtooth', at: i * 0.8, soft: 0.05 }); k.tone(0.16, 0.42, 860, 420, { type: 'sawtooth', at: i * 0.8 + 0.38, soft: 0.05 }); } }],
    alarm: [2500, 0.7, k => { for (let i = 0; i < 2; i++) { k.tone(0.16, 0.14, 740, 730, { type: 'square', at: i * 0.32 }); k.tone(0.16, 0.14, 560, 550, { type: 'square', at: i * 0.32 + 0.15 }); } }],
    click: [30, 0.05, k => { k.tone(0.12, 0.035, 900, 500, { type: 'square' }); }],
    order: [80, 0.1, k => { k.tone(0.09, 0.05, 520, 640, { type: 'triangle' }); k.tone(0.09, 0.05, 780, 800, { type: 'triangle', at: 0.05 }); }],
    place: [80, 0.35, k => { k.hiss(0.4, 0.2, 700, 90); k.tone(0.4, 0.16, 140, 50); k.hiss(0.14, 0.12, 5000, 2500, { type: 'bandpass', q: 5, at: 0.13 }); }],
    built: [300, 0.6, k => { [392, 523, 659].forEach((f, i) => k.tone(0.17, 0.26, f, f, { type: 'triangle', at: i * 0.1 })); }],
    unit: [300, 0.35, k => { [523, 698].forEach((f, i) => k.tone(0.14, 0.18, f, f, { type: 'triangle', at: i * 0.09 })); }],
    tech: [300, 0.9, k => { [392, 494, 587, 784].forEach((f, i) => k.tone(0.15, 0.36, f, f, { type: 'triangle', at: i * 0.11 })); }],
    crate: [200, 0.5, k => { [880, 1175, 1568].forEach((f, i) => k.tone(0.11, 0.2, f, f, { at: i * 0.07 })); }],
    capture: [300, 0.8, k => { [330, 440, 554].forEach((f, i) => k.tone(0.12, 0.34, f, f, { type: 'sawtooth', at: i * 0.12 })); }],
    chat: [150, 0.2, k => { k.tone(0.12, 0.08, 1050, 1050); k.tone(0.1, 0.1, 1400, 1400, { at: 0.07 }); }],
    ping: [200, 0.6, k => { k.tone(0.2, 0.5, 1250, 1240); k.tone(0.1, 0.4, 2500, 2480, { at: 0.02 }); }],
    scan: [300, 1.2, k => { for (let i = 0; i < 4; i++) k.tone(0.1, 0.2, 1800 - i * 120, 900, { at: i * 0.24 }); k.hiss(0.08, 1.1, 1500, 2600, { type: 'bandpass', q: 6, soft: 0.2 }); }],
    morph: [150, 0.9, k => { k.hiss(0.2, 0.7, 500, 2600, { type: 'bandpass', q: 4, soft: 0.1 }); k.tone(0.12, 0.7, 90, 320, { type: 'sawtooth', soft: 0.05 }); k.hiss(0.3, 0.1, 1500, 300, { at: 0.7 }); }],
    win: [900, 2, k => { [392, 392, 523, 659, 784].forEach((f, i) => { k.tone(0.16, i === 4 ? 1.1 : 0.26, f, f, { type: 'triangle', at: i * 0.2 }); k.tone(0.08, i === 4 ? 1.1 : 0.26, f / 2, f / 2, { type: 'sawtooth', at: i * 0.2 }); }); }],
    lose: [900, 2, k => { [392, 370, 330, 247].forEach((f, i) => k.tone(0.16, i === 3 ? 1.2 : 0.36, f, f * 0.98, { type: 'triangle', at: i * 0.32 })); }]
  };

  function start() { // browsers allow sound only after a click or key press
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    ctx = new A();
    const press = ctx.createDynamicsCompressor(); press.threshold.value = -16; press.ratio.value = 5;
    out = ctx.createGain(); out.gain.value = volume * volume; out.connect(press); press.connect(ctx.destination);
  }
  ['pointerdown', 'keydown'].forEach(n => window.addEventListener(n, () => { try { start(); } catch (e) { ctx = null; } }, true));

  IB.sound = {
    names: Object.keys(S),
    play(name, v, side) {
      const s = S[name], now = performance.now();
      if (!s || !ctx || ctx.state !== 'running' || volume <= 0 || live > 26 || now - (last[name] || -1e9) < s[0]) return;
      const loud = v === undefined ? 1 : v;
      if (loud < 0.03) return;
      last[name] = now; live++;
      const g = ctx.createGain(); g.gain.value = loud;
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, side || 0)); g.connect(p); p.connect(out); } else g.connect(out);
      s[2](kit(ctx, g, ctx.currentTime + 0.005));
      setTimeout(() => { live--; g.disconnect(); }, s[1] * 1000 + 300);
    },
    say(text, urgent) { // only voices that live on the device: nothing is sent anywhere
      const T = window.speechSynthesis, now = performance.now();
      if (!voice || volume <= 0 || !T || !window.SpeechSynthesisUtterance || (!urgent && (T.speaking || now - lastSaid < 3500))) return;
      const vs = T.getVoices().filter(q => q.localService && /^en/i.test(q.lang));
      if (!vs.length) return;
      if (urgent) T.cancel();
      const u = new SpeechSynthesisUtterance(text); u.voice = vs[0]; u.lang = vs[0].lang; u.rate = 1.08; u.pitch = 0.9; u.volume = Math.min(1, volume * 1.2);
      lastSaid = now; T.speak(u);
    },
    set(v, talk) { volume = Math.max(0, Math.min(1, v)); voice = !!talk; if (out) out.gain.value = volume * volume; if (!voice && window.speechSynthesis) window.speechSynthesis.cancel(); },
    // For testing: the loudest sample and length of a sound, rendered silently
    async measure(name) {
      const c = new OfflineAudioContext(1, 22050 * 5, 22050); S[name][2](kit(c, c.destination, 0));
      const d = (await c.startRendering()).getChannelData(0); let top = 0, end = 0;
      for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > top) top = a; if (a > 0.01) end = i; }
      return [top, end / 22050];
    }
  };
})();
