/**
 * Ambient Sound Engine (optional, disabled by default)
 * Uses pure Web Audio API synthesis so there are zero broken audio files
 * and zero large binary downloads. Never autoplays; only initializes on an
 * explicit user toggle click.
 */
class AmbientAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = false;
    this.nodes = [];
  }

  toggle() {
    if (this.enabled) {
      this.disable();
    } else {
      this.enable();
    }
    return this.enabled;
  }

  enable() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0;
        this.master.connect(this.ctx.destination);
        this._buildPad();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.master.gain.value, now);
      this.master.gain.linearRampToValueAtTime(0.055, now + 1.8);
      this.enabled = true;
      return true;
    } catch {
      return false;
    }
  }

  disable() {
    if (!this.ctx || !this.master) {
      this.enabled = false;
      return;
    }
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0.0001, now + 0.9);
    this.enabled = false;
  }

  _buildPad() {
    // Warm Dmaj9-ish ambient harmonic bed (extremely gentle)
    const freqs = [146.83, 220.0, 277.18, 329.63];
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 520;
    filter.Q.value = 0.7;
    filter.connect(this.master);

    // Slow breathing filter modulation
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.05;
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    this.nodes.push(lfo);

    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      osc.frequency.value = f;
      osc.detune.value = (idx - 1.5) * 4;
      gain.gain.value = idx === 0 ? 0.34 : 0.14;
      osc.connect(gain);
      gain.connect(filter);
      osc.start();
      this.nodes.push(osc);
    });
  }

  /** Soft delicate chime for reveals and transitions (only if sound is enabled) */
  playChime(type = "reveal") {
    if (!this.enabled || !this.ctx || this.ctx.state !== "running") return;
    try {
      const now = this.ctx.currentTime;
      const notes =
        type === "reveal"
          ? [440, 554.37, 659.25]
          : type === "submit"
            ? [392, 587.33]
            : [329.63, 440, 587.33, 659.25];

      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const start = now + i * 0.11;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.06, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.65);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 1.7);
      });
    } catch {
      // Ignore audio errors gracefully
    }
  }
}

export const ambientAudio = new AmbientAudio();
