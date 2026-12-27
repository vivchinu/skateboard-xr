/**
 * Zero-dependency Web Audio procedural skateboard sound synthesizer.
 * Generates wheel rolling hum, wood deck ollie pop, flip whoosh, metallic rail grind,
 * landing thump, bail rattle, and combo bank chime.
 */
export class SkateSoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._rollGain = null;
    this._rollFilter = null;
    this._grindGain = null;
    this._grindFilter = null;
    this._noiseBuffer = null;
    this._unlocked = false;
  }

  unlock() {
    if (this._unlocked || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this._buildNoiseBuffer();
      this._setupContinuousLoops();
      this._unlocked = true;
    } catch {
      // Ignore audio init errors in restricted environments
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this._rollGain && this.ctx) {
      this._rollGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
    if (this._grindGain && this.ctx) {
      this._grindGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _buildNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink/brown-tinted noise ideal for urethane bearings on concrete
      data[i] = (lastOut + 0.08 * white) / 1.08;
      lastOut = data[i];
      data[i] *= 2.4;
    }
    this._noiseBuffer = buffer;
  }

  _setupContinuousLoops() {
    // 1. Urethane wheels rolling hum
    const rollSrc = this.ctx.createBufferSource();
    rollSrc.buffer = this._noiseBuffer;
    rollSrc.loop = true;

    this._rollFilter = this.ctx.createBiquadFilter();
    this._rollFilter.type = 'bandpass';
    this._rollFilter.frequency.value = 180;
    this._rollFilter.Q.value = 1.1;

    this._rollGain = this.ctx.createGain();
    this._rollGain.gain.value = 0;

    rollSrc.connect(this._rollFilter);
    this._rollFilter.connect(this._rollGain);
    this._rollGain.connect(this.ctx.destination);
    rollSrc.start();

    // 2. Metallic steel rail grind scrape
    const grindSrc = this.ctx.createBufferSource();
    grindSrc.buffer = this._noiseBuffer;
    grindSrc.loop = true;

    this._grindFilter = this.ctx.createBiquadFilter();
    this._grindFilter.type = 'bandpass';
    this._grindFilter.frequency.value = 2400;
    this._grindFilter.Q.value = 4.2;

    this._grindGain = this.ctx.createGain();
    this._grindGain.gain.value = 0;

    grindSrc.connect(this._grindFilter);
    this._grindFilter.connect(this._grindGain);
    this._grindGain.connect(this.ctx.destination);
    grindSrc.start();
  }

  updateContinuous(state) {
    if (!this._unlocked || !this.ctx || this.muted) return;
    if (this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const speedNorm = Math.min(1, state.speed / 11);

    // Wheel roll only when grounded & not grinding
    const targetRoll = state.grounded && !state.grinding && !state.bailed ? speedNorm * 0.14 : 0;
    const targetFreq = state.surface === 'birch' ? 140 + speedNorm * 220 : 185 + speedNorm * 280;
    this._rollGain.gain.setTargetAtTime(targetRoll, now, 0.05);
    this._rollFilter.frequency.setTargetAtTime(targetFreq, now, 0.06);

    // Rail grind metallic shimmer OR urethane powerslide screech
    const targetGrind = state.grinding
      ? 0.14 + speedNorm * 0.08
      : state.powersliding && state.speed > 2.2
        ? 0.09 + speedNorm * 0.06
        : 0;
    const targetGrindFreq = state.grinding ? 2100 + speedNorm * 1400 : 1250 + speedNorm * 550;
    this._grindGain.gain.setTargetAtTime(targetGrind, now, 0.025);
    this._grindFilter.frequency.setTargetAtTime(targetGrindFreq, now, 0.05);
  }

  playOllie() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.08);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playFlip() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.14);
  }

  playLand(intensity = 1) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const amp = Math.min(0.28, 0.1 + intensity * 0.03);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    gain.gain.setValueAtTime(amp, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playBail() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  playComboBank() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const start = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  playStarPickup() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.09);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playPerfectLanding() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const notes = [440, 659.25, 880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const start = now + idx * 0.035;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  }

  _canPlay() {
    if (this.muted || !this._unlocked || !this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }
}
