// Web Audio synthesizer replicating Chess.com's tactile wood/click board sounds
window.ChessSound = (() => {
  let ctx = null;
  let enabled = true;

  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type = 'triangle', gainVal = 0.16, delay = 0) {
    const c = ensure();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.45), now + dur);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  return {
    setEnabled(v) { enabled = !!v; },
    isEnabled() { return enabled; },
    move() { tone(240, 0.065, 'triangle', 0.22); },
    capture() { tone(165, 0.09, 'sawtooth', 0.2); tone(310, 0.05, 'triangle', 0.14, 0.015); },
    castle() { tone(230, 0.06, 'triangle', 0.2); tone(275, 0.065, 'triangle', 0.2, 0.075); },
    check() { tone(520, 0.09, 'sine', 0.22); tone(410, 0.12, 'triangle', 0.18, 0.05); },
    promote() { tone(440, 0.07, 'sine', 0.18); tone(660, 0.11, 'sine', 0.2, 0.06); },
    gameEnd() { tone(330, 0.14, 'triangle', 0.2); tone(440, 0.16, 'triangle', 0.2, 0.11); tone(554, 0.22, 'sine', 0.22, 0.22); },
    illegal() { tone(120, 0.12, 'sawtooth', 0.15); },
    puzzleOk() { tone(523, 0.08, 'sine', 0.18); tone(659, 0.12, 'sine', 0.2, 0.07); },
    puzzleWrong() { tone(190, 0.14, 'sawtooth', 0.18); tone(140, 0.16, 'sawtooth', 0.18, 0.1); },
  };
})();
