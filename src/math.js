export const TAU = Math.PI * 2;
export const DEFAULT_HARMONIC_COUNT = 8;
export const SHAPES = Object.freeze(['sine', 'square', 'sawtooth', 'triangle', 'clarinet']);

export function clamp(value, minimum = 0, maximum = 1) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function degreesToRadians(degrees) {
  return Number(degrees) * Math.PI / 180;
}

export function radiansToDegrees(radians) {
  return Number(radians) * 180 / Math.PI;
}

export function complex(re = 0, im = 0) {
  return { re, im };
}

export function toComplex(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Wave samples must be finite numbers.');
    return complex(value, 0);
  }
  const re = Number(value?.re);
  const im = Number(value?.im ?? 0);
  if (!Number.isFinite(re) || !Number.isFinite(im)) {
    throw new TypeError('Complex values need finite re and im fields.');
  }
  return complex(re, im);
}

export function complexAdd(a, b) {
  return complex(a.re + b.re, a.im + b.im);
}

export function complexMultiply(a, b) {
  return complex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
}

export function complexMagnitude(value) {
  const c = toComplex(value);
  return Math.hypot(c.re, c.im);
}

export function complexPhase(value) {
  const c = toComplex(value);
  return Math.atan2(c.im, c.re);
}

// Signed coefficients use the convention sum c_n sin(n t).
export function harmonicCoefficient(shape, harmonic) {
  if (!Number.isInteger(harmonic) || harmonic < 1) return 0;
  const n = harmonic;
  switch (shape) {
    case 'sine':
      return n === 1 ? 1 : 0;
    case 'square':
      return n % 2 === 1 ? 4 / (Math.PI * n) : 0;
    case 'sawtooth':
      return 2 * (n % 2 === 1 ? 1 : -1) / (Math.PI * n);
    case 'triangle':
      if (n % 2 === 0) return 0;
      return 8 * (((n - 1) / 2) % 2 === 0 ? 1 : -1) / (Math.PI ** 2 * n ** 2);
    case 'clarinet':
      return n % 2 === 1 ? 1 / n ** 1.35 : 0;
    default:
      return 0;
  }
}

export function harmonicAmplitude(shape, harmonic) {
  return Math.abs(harmonicCoefficient(shape, harmonic));
}

export function harmonicPhase(shape, harmonic) {
  return harmonicCoefficient(shape, harmonic) < 0 ? Math.PI : 0;
}

export function shapeHarmonics(shape, count = DEFAULT_HARMONIC_COUNT, normalize = false) {
  const size = Math.max(0, Math.floor(count));
  const fundamental = Math.abs(harmonicCoefficient(shape, 1)) || 1;
  return Array.from({ length: size }, (_, index) => {
    const harmonic = index + 1;
    const coefficient = harmonicCoefficient(shape, harmonic);
    return {
      harmonic,
      amplitude: Math.abs(coefficient) / (normalize ? fundamental : 1),
      phase: coefficient < 0 ? Math.PI : 0
    };
  });
}

export function sampleHarmonics(harmonics, t) {
  let value = 0;
  harmonics.forEach((entry, index) => {
    if (typeof entry === 'number') {
      value += entry * Math.sin((index + 1) * t);
      return;
    }
    const harmonic = entry.harmonic ?? index + 1;
    const amplitude = Number(entry.amplitude ?? 0);
    const phase = Number(entry.phase ?? 0);
    value += amplitude * Math.sin(harmonic * t + phase);
  });
  return value;
}

export function sampleHarmonicSet(harmonics, t) {
  return sampleHarmonics(harmonics, t);
}

export function sampleShape(shape, t, count = DEFAULT_HARMONIC_COUNT, normalize = false) {
  return sampleHarmonics(shapeHarmonics(shape, count, normalize), t);
}

export function sampleWave(shape, size = 128, count = DEFAULT_HARMONIC_COUNT, normalize = false) {
  const length = Math.max(0, Math.floor(size));
  return Array.from({ length }, (_, index) => sampleShape(shape, TAU * index / length, count, normalize));
}

export function sampleHarmonicWave(harmonics, size = 256) {
  const length = Math.max(0, Math.floor(size));
  return Array.from({ length }, (_, index) => sampleHarmonicSet(harmonics, TAU * index / length));
}

export function waveRms(samples) {
  if (!samples.length) return 0;
  return Math.sqrt(samples.reduce((sum, value) => sum + Number(value) ** 2, 0) / samples.length);
}

export function pointsFromSamples(samples) {
  if (!samples.length) return [];
  const points = samples.map((value, index) => ({ x: index / samples.length, y: value }));
  points.push({ x: 1, y: samples[0] });
  return points;
}

export function resamplePoints(points, size = 128) {
  const length = Math.max(0, Math.floor(size));
  if (!length) return [];
  if (!points.length) return new Array(length).fill(0);
  const sorted = points
    .map((point) => ({ x: clamp(Number(point.x), 0, 1), y: Number(point.y) || 0 }))
    .sort((a, b) => a.x - b.x);
  if (sorted.length === 1) return new Array(length).fill(sorted[0].y);
  const result = [];
  let cursor = 0;
  for (let index = 0; index < length; index += 1) {
    const x = index / length;
    while (cursor < sorted.length - 2 && sorted[cursor + 1].x < x) cursor += 1;
    const left = sorted[cursor];
    const right = sorted[cursor + 1];
    if (x <= left.x) {
      result.push(left.y);
    } else if (x >= right.x) {
      result.push(right.y);
    } else {
      const amount = (x - left.x) / (right.x - left.x || 1);
      result.push(left.y + (right.y - left.y) * amount);
    }
  }
  return result;
}

function directTransform(input, sign) {
  const values = input.map(toComplex);
  const n = values.length;
  if (!n) return [];
  const output = new Array(n);
  for (let k = 0; k < n; k += 1) {
    let re = 0;
    let im = 0;
    for (let index = 0; index < n; index += 1) {
      const angle = sign * TAU * k * index / n;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const value = values[index];
      re += value.re * cosine - value.im * sine;
      im += value.re * sine + value.im * cosine;
    }
    output[k] = complex(re, im);
  }
  return output;
}

export function dft(samples) {
  return directTransform(samples, -1);
}

function isPowerOfTwo(value) {
  return value > 0 && (value & (value - 1)) === 0;
}

function fftComplex(input) {
  const values = input.map(toComplex);
  const n = values.length;
  if (!n) return [];
  if (!isPowerOfTwo(n)) return directTransform(values, -1);
  const data = values.map((value) => complex(value.re, value.im));
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [data[i], data[j]] = [data[j], data[i]];
  }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = -TAU / length;
    const step = complex(Math.cos(angle), Math.sin(angle));
    for (let start = 0; start < n; start += length) {
      let weight = complex(1, 0);
      for (let offset = 0; offset < length / 2; offset += 1) {
        const even = data[start + offset];
        const odd = complexMultiply(data[start + offset + length / 2], weight);
        data[start + offset] = complexAdd(even, odd);
        data[start + offset + length / 2] = complex(even.re - odd.re, even.im - odd.im);
        weight = complexMultiply(weight, step);
      }
    }
  }
  return data;
}

export function fft(samples) {
  return fftComplex(samples);
}

export function transform(samples) {
  return fftComplex(samples);
}

export function inverseDft(spectrum) {
  const values = spectrum.map(toComplex);
  const n = values.length;
  if (!n) return [];
  return directTransform(values, 1).map((value) => complex(value.re / n, value.im / n));
}

export function inverseFft(spectrum) {
  const values = spectrum.map(toComplex);
  const n = values.length;
  if (!n) return [];
  if (!isPowerOfTwo(n)) return inverseDft(values);
  const conjugated = values.map((value) => complex(value.re, -value.im));
  return fftComplex(conjugated).map((value) => complex(value.re / n, -value.im / n));
}

export function inverseTransform(spectrum) {
  return isPowerOfTwo(spectrum.length) ? inverseFft(spectrum) : inverseDft(spectrum);
}

export function realValues(values) {
  return values.map((value) => toComplex(value).re);
}

export function parseval(samples, spectrum = transform(samples)) {
  const values = samples.map(toComplex);
  const bins = spectrum.map(toComplex);
  const n = values.length;
  const timeEnergy = values.reduce((sum, value) => sum + value.re ** 2 + value.im ** 2, 0);
  const frequencyEnergy = bins.reduce((sum, value) => sum + value.re ** 2 + value.im ** 2, 0) / (n || 1);
  return {
    timeEnergy,
    frequencyEnergy,
    relativeError: timeEnergy === 0 ? Math.abs(frequencyEnergy) : Math.abs(timeEnergy - frequencyEnergy) / timeEnergy
  };
}

export function fourierCoefficients(samples) {
  const n = samples.length;
  if (!n) return [];
  return transform(samples).map((value) => complex(value.re / n, value.im / n));
}

export function spectrumFromCoefficients(coefficients) {
  const n = coefficients.length;
  const last = Math.floor(n / 2);
  return Array.from({ length: last + 1 }, (_, harmonic) => {
    const value = toComplex(coefficients[harmonic]);
    const magnitude = complexMagnitude(value);
    return {
      harmonic,
      re: value.re,
      im: value.im,
      magnitude: harmonic === 0 || (n % 2 === 0 && harmonic === n / 2) ? magnitude : 2 * magnitude,
      phase: complexPhase(value)
    };
  });
}

export function spectrumFromSamples(samples) {
  return spectrumFromCoefficients(fourierCoefficients(samples));
}

function filteredSpectrum(spectrum, harmonicCount) {
  const n = spectrum.length;
  const maximum = Math.min(Math.floor(n / 2), Math.max(0, Math.floor(harmonicCount)));
  return spectrum.map((value, index) => {
    const keep = index === 0 || (index <= maximum) || (n - index <= maximum && index !== 0);
    return keep ? toComplex(value) : complex(0, 0);
  });
}

export function reconstruct(samples, harmonicCount = DEFAULT_HARMONIC_COUNT) {
  const n = samples.length;
  if (!n) return [];
  const filtered = filteredSpectrum(transform(samples), harmonicCount);
  return realValues(inverseTransform(filtered));
}

export function reconstructFromCoefficients(coefficients, harmonicCount = DEFAULT_HARMONIC_COUNT) {
  const n = coefficients.length;
  if (!n) return [];
  const raw = coefficients.map((value) => {
    const c = toComplex(value);
    return complex(c.re * n, c.im * n);
  });
  return realValues(inverseTransform(filteredSpectrum(raw, harmonicCount)));
}

export function rmse(a, b) {
  if (a.length !== b.length) throw new RangeError('Wave arrays must have the same length.');
  if (!a.length) return 0;
  let total = 0;
  for (let index = 0; index < a.length; index += 1) {
    const difference = Number(a[index]) - Number(b[index]);
    total += difference * difference;
  }
  return Math.sqrt(total / a.length);
}

export const reconstructionError = rmse;

export function reconstructionErrors(samples, maximumHarmonics = 16) {
  return Array.from({ length: maximumHarmonics + 1 }, (_, harmonic) => ({
    harmonic,
    error: rmse(samples, reconstruct(samples, harmonic))
  }));
}

export function epicyclesFromCoefficients(coefficients, harmonicCount = 8, time = 0) {
  const n = coefficients.length;
  if (!n) return { vectors: [], points: [{ x: 0, y: 0 }], end: { x: 0, y: 0 } };
  const maximum = Math.min(Math.floor(n / 2), Math.max(0, Math.floor(harmonicCount)));
  const order = [0];
  for (let harmonic = 1; harmonic <= maximum; harmonic += 1) {
    order.push(harmonic);
    if (n - harmonic !== harmonic) order.push(n - harmonic);
  }
  let x = 0;
  let y = 0;
  const points = [{ x, y }];
  const vectors = order.map((index) => {
    const coefficient = toComplex(coefficients[index]);
    const frequency = index <= n / 2 ? index : index - n;
    const radius = complexMagnitude(coefficient);
    const phase = complexPhase(coefficient);
    const angle = TAU * frequency * time + phase;
    const start = { x, y };
    x += radius * Math.cos(angle);
    y += radius * Math.sin(angle);
    const end = { x, y };
    points.push(end);
    return { index, frequency, radius, phase, start, end };
  });
  return { vectors, points, end: { x, y } };
}

export function fourierEpicycles(samples, harmonicCount = 8, time = 0) {
  return epicyclesFromCoefficients(fourierCoefficients(samples), harmonicCount, time);
}

export function phaseShiftedSine(t, phase = 0, amplitude = 1, harmonic = 1) {
  return amplitude * Math.sin(harmonic * t + phase);
}

export function cancellationSample(t, phase = Math.PI, enabled = true) {
  const original = Math.sin(t);
  if (!enabled) return original;
  const normalizedPhase = ((phase % TAU) + TAU) % TAU;
  if (Math.abs(normalizedPhase - Math.PI) < 1e-12) return 0;
  return original + Math.sin(t + phase);
}

export function cancellationResidual(phase = Math.PI, enabled = true, size = 256) {
  const length = Math.max(1, Math.floor(size));
  let total = 0;
  for (let index = 0; index < length; index += 1) {
    const value = cancellationSample(TAU * index / length, phase, enabled);
    total += value * value;
  }
  return Math.sqrt(total / length);
}

export function scoreMatch(target, candidate, options = {}) {
  if (target.length !== candidate.length) throw new RangeError('Target and candidate need the same length.');
  const error = rmse(target, candidate);
  const scale = typeof options === 'number' ? options : Number(options.scale ?? 1.5);
  const safeScale = scale > 0 ? scale : 1.5;
  const matchPercent = clamp(100 * (1 - error / safeScale), 0, 100);
  const stars = matchPercent >= 95 ? 3 : matchPercent >= 85 ? 2 : matchPercent >= 70 ? 1 : 0;
  return {
    rmse: error,
    matchPercent,
    stars,
    complete: matchPercent >= 90,
    threshold: 90
  };
}

export function scoreHarmonicMatch(targetHarmonics, candidateHarmonics, size = 256, options = {}) {
  return scoreMatch(
    sampleHarmonicWave(targetHarmonics, size),
    sampleHarmonicWave(candidateHarmonics, size),
    options
  );
}

function h(harmonic, amplitude, phase = 0) {
  return { harmonic, amplitude, phase };
}

export const PUZZLES = Object.freeze([
  {
    id: 'overtone',
    title: 'The missing overtone',
    description: 'A plain tone is hiding one partner. Find the second harmonic and its level.',
    harmonics: [1, 2],
    target: [h(1, 0.9), h(2, 0.35)],
    initial: [h(1, 0.55), h(2, 0)],
    hint: 'Keep H1 near 0.90, then raise H2 to about 0.35 with both phases at 0 degrees.'
  },
  {
    id: 'odd-steps',
    title: 'Odd steps',
    description: 'The target has a hollow, woody edge. Odd harmonics are the clue.',
    harmonics: [1, 3, 5],
    target: [h(1, 1), h(3, 0.33), h(5, 0.2)],
    initial: [h(1, 0.8), h(3, 0), h(5, 0)],
    hint: 'Use H1 at 1.00, H3 at 0.33, and H5 at 0.20. All three phases start at 0 degrees.'
  },
  {
    id: 'phase-twist',
    title: 'The phase twist',
    description: 'The levels are only half the story. Rotate each harmonic into alignment.',
    harmonics: [1, 2, 3],
    target: [h(1, 0.75), h(2, 0.5, Math.PI / 2), h(3, 0.25, Math.PI)],
    initial: [h(1, 0.75), h(2, 0.5), h(3, 0.25)],
    hint: 'Leave the amplitudes alone. Set H2 to 90 degrees and H3 to 180 degrees.'
  },
  {
    id: 'triangle-trail',
    title: 'Triangle trail',
    description: 'Follow the alternating signs that make a triangle wave from odd harmonics.',
    harmonics: [1, 3, 5, 7],
    target: [h(1, 1), h(3, 0.11, Math.PI), h(5, 0.04), h(7, 0.02, Math.PI)],
    initial: [h(1, 0.7), h(3, 0.1), h(5, 0.04), h(7, 0.02)],
    hint: 'H3 and H7 need a 180 degree flip. H1 is 1.00, H5 stays at 0 degrees.'
  },
  {
    id: 'clarinet-code',
    title: 'Clarinet code',
    description: 'Build the reedy final wave from five precise harmonic instructions.',
    harmonics: [1, 2, 3, 4, 5],
    target: [h(1, 0.85), h(2, 0.2, Math.PI / 2), h(3, 0.4, Math.PI), h(4, 0.15, 3 * Math.PI / 2), h(5, 0.25)],
    initial: [h(1, 0.4), h(2, 0.1), h(3, 0.1), h(4, 0.1), h(5, 0.1)],
    hint: 'Use amplitudes 0.85, 0.20, 0.40, 0.15, 0.25. Phases are 0, 90, 180, 270, 0 degrees.'
  }
]);

export function puzzleById(id) {
  return PUZZLES.find((puzzle) => puzzle.id === id) ?? null;
}

export function nextPuzzle(index) {
  return PUZZLES[index + 1] ?? null;
}

export function completedPuzzleCount(completed) {
  const ids = completed instanceof Set ? completed : new Set(completed);
  return PUZZLES.filter((puzzle) => ids.has(puzzle.id)).length;
}

export function seededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
