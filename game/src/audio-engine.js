// Procedural WebAudio: engine hum tied to throttle, ring chimes that climb with
// the combo, stall buzzer, delivery fanfare. No audio files, mutable with M.
export function createAudioEngine() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let muted = false;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 72;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();
    // Wind: looped filtered noise, gain follows airspeed.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter).connect(windGain).connect(master);
    windSource.start();
    return true;
  }

  function tone(freq, seconds, type = 'sine', volume = 0.22, delay = 0, slideTo = null) {
    if (!ctx || muted) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  return {
    ensureStarted,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    updateEngine(throttle, speed, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(58 + throttle * 86, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.05 : 0, t, 0.12);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.09, speed / 1400) : 0, t, 0.15);
    },
    ringChime(combo) {
      const base = 660 * Math.pow(1.059, Math.min(combo, 12)); // climbs a semitone per combo
      const jitter = 0.97 + Math.random() * 0.06;
      tone(base * jitter, 0.32, 'sine', 0.26);
      tone(base * 1.5 * jitter, 0.4, 'sine', 0.18, 0.06);
      tone(base * 2 * jitter, 0.5, 'triangle', 0.12, 0.12);
    },
    titheThud() { tone(150, 0.28, 'triangle', 0.2, 0, 82); },
    stallBuzzer() { tone(880, 0.14, 'square', 0.07); tone(880, 0.14, 'square', 0.07, 0.18); },
    deliveryFanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.42, 'triangle', 0.24, i * 0.11));
    },
    crashThud() {
      tone(90, 0.7, 'sine', 0.5, 0, 34);
      tone(220, 0.3, 'sawtooth', 0.16, 0, 55);
    },
    click() { tone(740, 0.07, 'triangle', 0.14); },
    titheLifted() { tone(440, 0.25, 'sine', 0.14, 0, 660); },
  };
}
