/* Poki SDK wrapper — safe when the SDK is missing (local testing / file://).
   Keeps gameplay events in the right order and never fires two of the same in a row. */
window.Poki = (function () {
  'use strict';
  let playing = false;     // gameplayStart fired and not yet stopped
  let inBreak = false;     // commercial break / ad in progress
  let initStarted = false;
  let ready = false;
  let queue = null;        // events waiting for SDK init to settle
  let onAdStart = null, onAdEnd = null;

  function raw() {
    return (typeof PokiSDK !== 'undefined' && PokiSDK && typeof PokiSDK.init === 'function') ? PokiSDK : null;
  }
  function call(name, args) {
    const s = raw();
    if (!s || typeof s[name] !== 'function') return undefined;
    try { return args ? s[name](args) : s[name](); } catch (e) { return undefined; }
  }
  function whenReady(fn) {
    if (queue) queue.push(fn); else fn();
  }
  function finishLoad() {
    call('gameLoadingFinished');
    const q = queue; queue = null;
    if (q) q.forEach(fn => { try { fn(); } catch (e) {} });
  }

  function init(opts) {
    if (initStarted) return;
    initStarted = true;
    if (opts) { onAdStart = opts.onAdStart || null; onAdEnd = opts.onAdEnd || null; }
    const s = raw();
    if (!s) { ready = true; return; }
    queue = [];
    let p = null;
    try { p = s.init(); } catch (e) { p = null; }
    if (!p || typeof p.then !== 'function') { ready = true; finishLoad(); return; }
    let settled = false;
    const settle = () => { if (settled) return; settled = true; ready = true; finishLoad(); };
    // never let a hanging SDK init block the game (e.g. SDK loaded outside Poki)
    if (typeof setTimeout === 'function') setTimeout(settle, 2500);
    p.then(settle, settle);
  }

  function gameplayStart() {
    whenReady(() => {
      if (playing || inBreak) return;
      playing = true;
      call('gameplayStart');
    });
  }
  function gameplayStop() {
    whenReady(() => {
      if (!playing) return;
      playing = false;
      call('gameplayStop');
    });
  }
  function commercialBreak() {
    if (!ready) {
      return new Promise(resolve => {
        if (initStarted) whenReady(() => { commercialBreak().then(resolve); });
        else resolve();
      });
    }
    if (inBreak) return Promise.resolve();
    inBreak = true;
    if (onAdStart) { try { onAdStart(); } catch (e) {} }
    const s = raw();
    let p = null;
    if (s && typeof s.commercialBreak === 'function') {
      try { p = s.commercialBreak(() => { if (onAdStart) { try { onAdStart(); } catch (e) {} } }); } catch (e) { p = null; }
    }
    if (!p || typeof p.then !== 'function') { endBreak(); return Promise.resolve(); }
    return p.then(() => { endBreak(); }, () => { endBreak(); });
  }
  function endBreak() {
    inBreak = false;
    if (onAdEnd) { try { onAdEnd(); } catch (e) {} }
  }

  return {
    init,
    gameplayStart,
    gameplayStop,
    commercialBreak,
    isAdPlaying: () => inBreak,
    isPlaying: () => playing,
    isReady: () => ready,
  };
})();
