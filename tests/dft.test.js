import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAU,
  complex,
  dft,
  fft,
  transform,
  inverseDft,
  inverseFft,
  inverseTransform,
  realValues,
  parseval,
  fourierCoefficients,
  spectrumFromSamples,
  spectrumFromCoefficients,
  reconstruct,
  reconstructFromCoefficients,
  reconstructionErrors,
  rmse,
  epicyclesFromCoefficients,
  fourierEpicycles,
  sampleWave,
  sampleHarmonicWave,
  seededRandom
} from '../src/math.js';

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
}

function complexClose(actual, expected, tolerance = 1e-8) {
  close(actual.re, expected.re, tolerance);
  close(actual.im, expected.im, tolerance);
}

function arrayClose(actual, expected, tolerance = 1e-8) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => close(value, expected[index], tolerance));
}

function samples(size, variant = 0) {
  return Array.from({ length: size }, (_, index) => {
    const t = TAU * index / size;
    return Math.sin((variant % 3 + 1) * t) + 0.2 * Math.cos(2 * t + 0.3) + 0.07 * Math.sin(5 * t);
  });
}

test('DFT of an empty input is empty', () => assert.deepEqual(dft([]), []));
test('DFT returns one bin per sample', () => assert.equal(dft(samples(8)).length, 8));
test('constant signal puts all energy in DC', () => {
  const spectrum = dft(new Array(8).fill(2));
  complexClose(spectrum[0], complex(16, 0));
});
test('constant signal has zero nonzero bins', () => {
  const spectrum = dft(new Array(8).fill(2));
  spectrum.slice(1).forEach((value) => complexClose(value, complex(0, 0)));
});
test('sine DFT has a half-length fundamental magnitude', () => {
  const n = 16;
  const spectrum = dft(sampleWave('sine', n));
  close(Math.hypot(spectrum[1].re, spectrum[1].im), n / 2);
});
test('sine DFT fundamental is negative imaginary', () => {
  const n = 16;
  const spectrum = dft(sampleWave('sine', n));
  close(spectrum[1].re, 0);
  close(spectrum[1].im, -n / 2);
});
test('cosine DFT fundamental is real', () => {
  const n = 16;
  const values = Array.from({ length: n }, (_, index) => Math.cos(TAU * index / n));
  const spectrum = dft(values);
  close(spectrum[1].re, n / 2);
  close(spectrum[1].im, 0);
});
test('inverse DFT of an empty input is empty', () => assert.deepEqual(inverseDft([]), []));
test('inverse DFT round trips a real signal', () => {
  const original = samples(16);
  arrayClose(realValues(inverseDft(dft(original))), original);
});
test('inverse FFT round trips a power-of-two signal', () => {
  const original = samples(32, 1);
  arrayClose(realValues(inverseFft(fft(original))), original);
});
test('inverse transform round trips a non-power-of-two signal', () => {
  const original = samples(15, 2);
  arrayClose(realValues(inverseTransform(transform(original))), original);
});
test('FFT agrees with direct DFT at eight samples', () => {
  const original = samples(8);
  fft(original).forEach((value, index) => complexClose(value, dft(original)[index]));
});
test('FFT agrees with direct DFT at sixteen samples', () => {
  const original = samples(16, 1);
  fft(original).forEach((value, index) => complexClose(value, dft(original)[index]));
});
test('transform falls back to DFT for fifteen samples', () => {
  const original = samples(15);
  transform(original).forEach((value, index) => complexClose(value, dft(original)[index]));
});
test('realValues extracts real components', () => assert.deepEqual(realValues([complex(2, 4), complex(-1, 3)]), [2, -1]));
test('Parseval energies agree for a real signal', () => {
  const result = parseval(samples(16));
  close(result.timeEnergy, result.frequencyEnergy);
});
test('Parseval relative error is near zero', () => assert.ok(parseval(samples(32, 1)).relativeError < 1e-10));
test('Parseval handles a silent signal', () => {
  const result = parseval(new Array(8).fill(0));
  assert.equal(result.timeEnergy, 0);
  assert.equal(result.frequencyEnergy, 0);
});
test('Parseval handles complex samples', () => {
  const values = [complex(1, 2), complex(-0.5, 0.25), complex(2, -1), complex(0, 0.5)];
  const result = parseval(values);
  close(result.timeEnergy, result.frequencyEnergy);
});
test('Fourier coefficients normalize DC to the mean', () => {
  const coefficients = fourierCoefficients(new Array(8).fill(3));
  complexClose(coefficients[0], complex(3, 0));
});
test('spectrum has DC through Nyquist bins', () => assert.equal(spectrumFromSamples(samples(16)).length, 9));
test('spectrum of a unit sine has unit fundamental magnitude', () => {
  const spectrum = spectrumFromSamples(sampleWave('sine', 32));
  close(spectrum[1].magnitude, 1);
});
test('spectrum DC magnitude is the signal mean', () => {
  const spectrum = spectrumFromSamples(new Array(8).fill(0.75));
  close(spectrum[0].magnitude, 0.75);
});
test('spectrum from coefficients matches spectrum from samples', () => {
  const original = samples(16);
  const a = spectrumFromSamples(original);
  const b = spectrumFromCoefficients(fourierCoefficients(original));
  a.forEach((value, index) => {
    close(value.magnitude, b[index].magnitude);
    close(value.phase, b[index].phase);
  });
});
test('reconstructing no samples returns an empty array', () => assert.deepEqual(reconstruct([], 4), []));
test('full harmonic reconstruction restores the original', () => {
  const original = samples(32);
  arrayClose(reconstruct(original, 16), original);
});
test('zero harmonics reconstruct only the DC mean', () => {
  const original = samples(16);
  const result = reconstruct(original, 0);
  const mean = original.reduce((sum, value) => sum + value, 0) / original.length;
  result.forEach((value) => close(value, mean));
});
test('coefficient reconstruction matches sample reconstruction', () => {
  const original = samples(32, 1);
  const coefficients = fourierCoefficients(original);
  arrayClose(reconstructFromCoefficients(coefficients, 5), reconstruct(original, 5));
});
test('RMSE of identical arrays is zero', () => assert.equal(rmse([1, 2, 3], [1, 2, 3]), 0));
test('RMSE matches a hand-computed value', () => close(rmse([0, 2], [0, 0]), Math.sqrt(2)));
test('RMSE rejects mismatched lengths', () => assert.throws(() => rmse([1], [1, 2]), RangeError));
test('RMSE of empty arrays is zero', () => assert.equal(rmse([], []), 0));
test('reconstructionErrors includes zero through maximum N', () => assert.equal(reconstructionErrors(samples(16), 7).length, 8));
test('square reconstruction error is monotonic as N grows', () => {
  const original = sampleWave('square', 64, 32, true);
  const errors = reconstructionErrors(original, 16).map((entry) => entry.error);
  for (let index = 1; index < errors.length; index += 1) assert.ok(errors[index] <= errors[index - 1] + 1e-9);
});
test('sawtooth reconstruction error is monotonic as N grows', () => {
  const original = sampleWave('sawtooth', 64, 32, true);
  const errors = reconstructionErrors(original, 16).map((entry) => entry.error);
  for (let index = 1; index < errors.length; index += 1) assert.ok(errors[index] <= errors[index - 1] + 1e-9);
});
test('triangle reconstruction error is monotonic as N grows', () => {
  const original = sampleWave('triangle', 64, 32, true);
  const errors = reconstructionErrors(original, 16).map((entry) => entry.error);
  for (let index = 1; index < errors.length; index += 1) assert.ok(errors[index] <= errors[index - 1] + 1e-9);
});
test('more harmonics reduce square reconstruction error', () => {
  const original = sampleWave('square', 64, 32, true);
  assert.ok(rmse(original, reconstruct(original, 12)) <= rmse(original, reconstruct(original, 2)) + 1e-9);
});
test('empty epicycles have one origin point', () => assert.deepEqual(epicyclesFromCoefficients([], 4).points, [{ x: 0, y: 0 }]));
test('DC epicycle ends at the constant value', () => {
  const model = epicyclesFromCoefficients(fourierCoefficients(new Array(8).fill(2)), 0, 0.4);
  close(model.end.x, 2);
  close(model.end.y, 0);
});
test('full epicycles start at the first sample', () => {
  const original = samples(16);
  const model = fourierEpicycles(original, 8, 0);
  close(model.end.x, original[0]);
  close(model.end.y, 0);
});
test('full epicycles hit each original sample at its time', () => {
  const original = samples(16, 1);
  for (let index = 0; index < original.length; index += 1) {
    const model = fourierEpicycles(original, 8, index / original.length);
    close(model.end.x, original[index], 1e-7);
    close(model.end.y, 0, 1e-7);
  }
});
test('epicycles include negative frequency partners', () => {
  const model = fourierEpicycles(samples(16), 2, 0);
  assert.ok(model.vectors.some((vector) => vector.frequency < 0));
});
test('two harmonics produce five vectors for a real signal', () => assert.equal(fourierEpicycles(samples(16), 2, 0).vectors.length, 5));
test('epicycle helper and sample wrapper agree', () => {
  const original = samples(16);
  const coefficients = fourierCoefficients(original);
  const a = epicyclesFromCoefficients(coefficients, 3, 0.17);
  const b = fourierEpicycles(original, 3, 0.17);
  close(a.end.x, b.end.x);
  close(a.end.y, b.end.y);
});
test('seeded random repeats the same sequence', () => {
  const a = seededRandom(42);
  const b = seededRandom(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});
test('different seeds produce different sequences', () => {
  const a = seededRandom(1);
  const b = seededRandom(2);
  assert.notEqual(a(), b());
});

for (const size of [4, 8, 16, 32]) {
  test(`FFT inverse round trip at size ${size}`, () => {
    const original = samples(size, size);
    arrayClose(realValues(inverseFft(fft(original))), original);
  });
  test(`Parseval holds at size ${size}`, () => {
    const result = parseval(samples(size, size + 1));
    close(result.timeEnergy, result.frequencyEnergy);
  });
}

for (const shape of ['sine', 'square', 'sawtooth', 'triangle']) {
  test(`${shape} full Fourier reconstruction is accurate`, () => {
    const original = sampleWave(shape, 32, 16, true);
    arrayClose(reconstruct(original, 16), original, 1e-7);
  });
}
