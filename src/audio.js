function audioContextClass() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext ?? window.webkitAudioContext ?? null;
}

function harmonicArrays(harmonics) {
  const highest = harmonics.reduce((maximum, entry, index) => {
    const harmonic = typeof entry === 'number' ? index + 1 : Number(entry.harmonic ?? index + 1);
    return Math.max(maximum, harmonic);
  }, 1);
  const real = new Float32Array(highest + 1);
  const imaginary = new Float32Array(highest + 1);
  harmonics.forEach((entry, index) => {
    const harmonic = typeof entry === 'number' ? index + 1 : Number(entry.harmonic ?? index + 1);
    const amplitude = typeof entry === 'number' ? entry : Number(entry.amplitude ?? 0);
    const phase = typeof entry === 'number' ? 0 : Number(entry.phase ?? 0);
    if (harmonic < 1 || !Number.isFinite(harmonic)) return;
    real[harmonic] = amplitude * Math.sin(phase);
    imaginary[harmonic] = amplitude * Math.cos(phase);
  });
  return { real, imaginary };
}

export class ProceduralAudio {
  constructor() {
    this.context = null;
    this.master = null;
    this.voices = [];
    this.mode = 'idle';
    this.harmonics = [];
    this.fundamental = 220;
    this.phase = Math.PI;
    this.cancellationEnabled = true;
  }

  get supported() {
    return Boolean(audioContextClass());
  }

  async ensureContext() {
    const Context = audioContextClass();
    if (!Context) throw new Error('Web Audio is not available in this browser.');
    if (!this.context) {
      this.context = new Context();
      this.master = this.context.createGain();
      this.master.gain.value = 0.7;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') await this.context.resume();
    return this.context;
  }

  makeWave(harmonics) {
    const arrays = harmonicArrays(harmonics);
    return this.context.createPeriodicWave(arrays.real, arrays.imaginary, { disableNormalization: true });
  }

  clearVoices() {
    const now = this.context?.currentTime ?? 0;
    this.voices.forEach(({ oscillator, gain }) => {
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.012);
        oscillator.stop(now + 0.05);
      } catch {
        // A voice can already be stopped when a browser suspends its context.
      }
    });
    this.voices = [];
  }

  async playHarmonics(harmonics, fundamental = 220) {
    const context = await this.ensureContext();
    this.clearVoices();
    this.mode = 'harmonics';
    this.harmonics = harmonics.map((entry) => ({ ...entry }));
    this.fundamental = fundamental;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.setPeriodicWave(this.makeWave(this.harmonics));
    oscillator.frequency.value = fundamental;
    gain.gain.value = 0.0001;
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start();
    gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.035);
    this.voices.push({ oscillator, gain });
  }

  updateHarmonics(harmonics, fundamental = this.fundamental) {
    this.harmonics = harmonics.map((entry) => ({ ...entry }));
    this.fundamental = fundamental;
    if (this.mode !== 'harmonics' || !this.context || !this.voices[0]) return;
    this.voices[0].oscillator.setPeriodicWave(this.makeWave(this.harmonics));
    this.voices[0].oscillator.frequency.setTargetAtTime(fundamental, this.context.currentTime, 0.02);
  }

  async playCancellation(phase = Math.PI, enabled = true) {
    const context = await this.ensureContext();
    this.clearVoices();
    this.mode = 'cancellation';
    this.phase = phase;
    this.cancellationEnabled = enabled;
    const original = context.createOscillator();
    const shifted = context.createOscillator();
    const originalGain = context.createGain();
    const shiftedGain = context.createGain();
    original.frequency.value = 220;
    shifted.frequency.value = 220;
    originalGain.gain.value = 0.0001;
    shiftedGain.gain.value = 0.0001;
    original.connect(originalGain);
    shifted.connect(shiftedGain);
    originalGain.connect(this.master);
    shiftedGain.connect(this.master);
    original.start();
    shifted.start();
    originalGain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.035);
    shiftedGain.gain.exponentialRampToValueAtTime(enabled ? 0.12 : 0.0001, context.currentTime + 0.035);
    this.voices.push(
      { oscillator: original, gain: originalGain },
      { oscillator: shifted, gain: shiftedGain }
    );
    this.updateCancellation(phase, enabled);
  }

  updateCancellation(phase = this.phase, enabled = this.cancellationEnabled) {
    this.phase = phase;
    this.cancellationEnabled = enabled;
    if (this.mode !== 'cancellation' || !this.context || this.voices.length < 2) return;
    const now = this.context.currentTime;
    const shiftedWave = this.makeWave([
      { harmonic: 1, amplitude: 1, phase }
    ]);
    this.voices[1].oscillator.setPeriodicWave(shiftedWave);
    this.voices[1].gain.gain.setTargetAtTime(enabled ? 0.12 : 0.0001, now, 0.025);
  }

  async stop() {
    this.clearVoices();
    this.mode = 'idle';
    if (this.context?.state === 'running') await this.context.suspend();
  }
}
