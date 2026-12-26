/* Tiny WebAudio sound engine — every sound is synthesised, zero audio files. */
window.Sound = (function () {
  'use strict';
  let ac = null, master = null;
  let muted = false;
  try { muted = localStorage.getItem('blendin_muted') === '1'; } catch (e) {}
  let adMuted = false, paused = false;

  function ensure() {
    if (ac) return ac;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0;
      master.connect(ac.destination);
    } catch (e) { ac = null; master = null; }
    return ac;
  }
  function canPlay() { return !muted && !adMuted && !paused; }
  function applyGain() {
    if (!ac || !master) return;
    const target = canPlay() ? 0.55 : 0;
    try { master.gain.setTargetAtTime(target, ac.currentTime, 0.015); } catch (e) { master.gain.value = target; }
  }
  function unlock() {
    if (!ensure()) return;
    if (ac.state === 'suspended' && ac.resume) { try { ac.resume(); } catch (e) {} }
    applyGain();
  }
  function tone(freq, dur, opt) {
    if (!ac || !canPlay()) return;
    opt = opt || {};
    const t0 = ac.currentTime + (opt.delay || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = opt.type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (opt.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.to), t0 + dur);
    const v = opt.vol || 0.2;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.04);
  }
  function noise(dur, opt) {
    if (!ac || !canPlay()) return;
    opt = opt || {};
    const t0 = ac.currentTime + (opt.delay || 0);
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf;
    const flt = ac.createBiquadFilter();
    flt.type = opt.filter || 'bandpass';
    flt.frequency.setValueAtTime(opt.from || 800, t0);
    if (opt.to) flt.frequency.exponentialRampToValueAtTime(Math.max(40, opt.to), t0 + dur);
    flt.Q.value = opt.q || 0.9;
    const g = ac.createGain();
    const v = opt.vol || 0.2;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.04);
  }

  /* ---- sound effects ---- */
  const S = {
    unlock,
    isMuted: () => muted,
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem('blendin_muted', muted ? '1' : '0'); } catch (e) {}
      applyGain();
      return muted;
    },
    adMute(on) { adMuted = !!on; applyGain(); },
    pause(on) { paused = !!on; applyGain(); },

    click() { unlock(); tone(620, 0.07, { type: 'triangle', vol: 0.18, to: 820 }); },
    back() { unlock(); tone(460, 0.08, { type: 'triangle', vol: 0.16, to: 320 }); },
    step() { tone(300, 0.04, { type: 'triangle', vol: 0.07, to: 250 }); },
    eat(match) {
      tone(250, 0.09, { type: 'square', vol: 0.10, to: 130 });
      noise(0.07, { vol: 0.12, from: 1500, to: 500 });
      tone(match ? 880 : 660, 0.11, { type: 'triangle', vol: 0.18, delay: 0.05 });
      if (match) tone(1320, 0.14, { type: 'triangle', vol: 0.16, delay: 0.12 });
    },
    blended(streak) {
      const base = 523.25 * Math.pow(1.0595, Math.min(5, Math.max(0, (streak || 1) - 1)) * 2);
      [1, 1.26, 1.5, 2].forEach((m, i) => {
        tone(base * m, 0.16, { type: 'triangle', vol: 0.18, delay: i * 0.06 });
      });
    },
    warn() {
      tone(880, 0.09, { type: 'square', vol: 0.10 });
      tone(880, 0.09, { type: 'square', vol: 0.10, delay: 0.17 });
    },
    scan() { noise(0.45, { vol: 0.20, from: 300, to: 1600, q: 1.4 }); },
    spotted() {
      tone(210, 0.32, { type: 'sawtooth', vol: 0.20, to: 70 });
      noise(0.16, { vol: 0.16, from: 400, to: 120, filter: 'lowpass' });
    },
    gameOver() {
      [440, 369.99, 293.66, 220].forEach((f, i) => {
        tone(f, 0.22, { type: 'triangle', vol: 0.20, delay: 0.05 + i * 0.15 });
      });
    },
  };
  return S;
})();
