// Emberline Circuit — sound, synthesized live.
// No sound files: a WebAudio graph builds the engine hum, the tyre skid,
// the countdown beeps and the finish fanfare from oscillators and filtered
// noise. Everything starts on the player's first gesture, as browsers
// require, and M (or the speaker button) silences it all.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidGain = null;
    this.skidSrc = null;
    this.started = false;
  }

  // Build the graph on the first gesture. Safe to call repeatedly.
  ensure() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    } catch {
      return;
    }
    this.started = true;
    const ctx = this.ctx;

    // Engine: two detuned saws through a lowpass, gain by throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 28;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 620;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter);
    this.engineOsc2.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(ctx.destination);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Skid: looped white noise through a bandpass, gain by slip.
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skidSrc = ctx.createBufferSource();
    this.skidSrc.buffer = buf;
    this.skidSrc.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 0.8;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSrc.connect(skidFilter);
    skidFilter.connect(this.skidGain);
    this.skidGain.connect(ctx.destination);
    this.skidSrc.start();
  }

  // Called every frame with the player's speed and slip: the engine note
  // climbs with speed, the skid swells with sideways slide.
  update(speedKmh, slip, throttle) {
    if (!this.started || !this.ctx || this.muted) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      if (this.skidGain) this.skidGain.gain.value = 0;
      return;
    }
    const t = this.ctx.currentTime;
    const rev = 0.35 + Math.min(1, speedKmh / 260) * 0.65;
    this.engineOsc.frequency.setTargetAtTime(52 + rev * 165, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(26 + rev * 82, t, 0.06);
    const loud = throttle > 0 || speedKmh > 5 ? 0.045 + rev * 0.05 : 0.012;
    this.engineGain.gain.setTargetAtTime(loud, t, 0.08);
    const skid = Math.min(1, Math.abs(slip) / 260);
    this.skidGain.gain.setTargetAtTime(skid * 0.11, t, 0.05);
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.started) return;
    // Silence at once; update() keeps it silent while muted.
    if (this.engineGain) this.engineGain.gain.value = 0;
    if (this.skidGain) this.skidGain.gain.value = 0;
  }

  beep(freq, dur = 0.14, type = 'sine', vol = 0.16) {
    if (!this.started || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  countdownTick() {
    this.beep(660, 0.16, 'square', 0.12);
  }

  goBeep() {
    this.beep(990, 0.4, 'square', 0.16);
  }

  lapChime() {
    this.beep(880, 0.12, 'sine', 0.14);
    setTimeout(() => this.beep(1174, 0.18, 'sine', 0.14), 110);
  }

  finishFanfare() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.22, 'triangle', 0.18), i * 130);
    });
  }
}
