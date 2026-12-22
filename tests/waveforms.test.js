import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAU,
  clamp,
  degreesToRadians,
  radiansToDegrees,
  harmonicCoefficient,
  harmonicAmplitude,
  harmonicPhase,
  shapeHarmonics,
  sampleHarmonics,
  sampleHarmonicSet,
  sampleShape,
  sampleWave,
  sampleHarmonicWave,
  waveRms,
  pointsFromSamples,
  resamplePoints
} from '../src/math.js';

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
}

test('TAU is one full circle', () => close(TAU, Math.PI * 2));
test('clamp preserves an interior value', () => assert.equal(clamp(0.4), 0.4));
test('clamp enforces the lower bound', () => assert.equal(clamp(-2), 0));
test('clamp enforces the upper bound', () => assert.equal(clamp(4), 1));
test('clamp supports custom bounds', () => assert.equal(clamp(12, 0, 10), 10));
test('degrees converts 180 to pi', () => close(degreesToRadians(180), Math.PI));
test('radians converts pi to 180', () => close(radiansToDegrees(Math.PI), 180));
test('sine has a unit fundamental', () => close(harmonicCoefficient('sine', 1), 1));
test('sine has no second harmonic', () => assert.equal(harmonicCoefficient('sine', 2), 0));
test('square fundamental matches the Fourier coefficient', () => close(harmonicCoefficient('square', 1), 4 / Math.PI));
test('square excludes even harmonics', () => assert.equal(harmonicCoefficient('square', 2), 0));
test('square third harmonic decays by three', () => close(harmonicCoefficient('square', 3), 4 / (3 * Math.PI)));
test('square excludes the fourth harmonic', () => assert.equal(harmonicCoefficient('square', 4), 0));
test('sawtooth fundamental matches the Fourier coefficient', () => close(harmonicCoefficient('sawtooth', 1), 2 / Math.PI));
test('sawtooth second harmonic has a negative sign', () => close(harmonicCoefficient('sawtooth', 2), -1 / Math.PI));
test('sawtooth third harmonic has a positive sign', () => close(harmonicCoefficient('sawtooth', 3), 2 / (3 * Math.PI)));
test('triangle fundamental matches the Fourier coefficient', () => close(harmonicCoefficient('triangle', 1), 8 / Math.PI ** 2));
test('triangle excludes even harmonics', () => assert.equal(harmonicCoefficient('triangle', 2), 0));
test('triangle third harmonic alternates sign', () => close(harmonicCoefficient('triangle', 3), -8 / (9 * Math.PI ** 2)));
test('triangle fifth harmonic returns positive', () => close(harmonicCoefficient('triangle', 5), 8 / (25 * Math.PI ** 2)));
test('clarinet excludes even harmonics', () => assert.equal(harmonicCoefficient('clarinet', 4), 0));
test('harmonic amplitude removes a negative sign', () => close(harmonicAmplitude('sawtooth', 2), 1 / Math.PI));
test('negative sawtooth coefficient becomes a pi phase', () => close(harmonicPhase('sawtooth', 2), Math.PI));
test('positive square coefficient has zero phase', () => assert.equal(harmonicPhase('square', 3), 0));
test('shape harmonics creates eight entries', () => assert.equal(shapeHarmonics('square', 8).length, 8));
test('shape harmonics labels harmonic numbers', () => assert.deepEqual(shapeHarmonics('sine', 3).map((entry) => entry.harmonic), [1, 2, 3]));
test('normalized square has a unit fundamental', () => close(shapeHarmonics('square', 8, true)[0].amplitude, 1));
test('normalized square third harmonic is one third', () => close(shapeHarmonics('square', 8, true)[2].amplitude, 1 / 3));
test('normalized sawtooth second harmonic has half amplitude', () => close(shapeHarmonics('sawtooth', 8, true)[1].amplitude, 1 / 2));
test('normalized sawtooth second harmonic carries pi phase', () => close(shapeHarmonics('sawtooth', 8, true)[1].phase, Math.PI));
test('numeric harmonic shorthand samples a sine', () => close(sampleHarmonics([1], Math.PI / 2), 1));
test('harmonic phase shifts the sampled value', () => close(sampleHarmonics([{ amplitude: 1, phase: Math.PI }], Math.PI / 2), -1));
test('sparse harmonic sets respect their harmonic number', () => close(sampleHarmonicSet([{ harmonic: 2, amplitude: 1, phase: 0 }], Math.PI / 4), 1));
test('sampleShape evaluates a sine at its peak', () => close(sampleShape('sine', Math.PI / 2), 1));
test('sampleWave returns the requested number of samples', () => assert.equal(sampleWave('sine', 32).length, 32));
test('sampleWave is periodic at the boundary', () => close(sampleWave('sine', 32)[0], sampleShape('sine', TAU), 1e-10));
test('sampleHarmonicWave returns the requested length', () => assert.equal(sampleHarmonicWave([{ harmonic: 1, amplitude: 1 }], 19).length, 19));
test('sine RMS approaches one over square root two', () => close(waveRms(sampleWave('sine', 128)), 1 / Math.sqrt(2), 1e-3));
test('zero wave RMS is zero', () => assert.equal(waveRms(new Array(16).fill(0)), 0));
test('points from samples include a closing point', () => assert.equal(pointsFromSamples([0, 1, 0]).length, 4));
test('closing point repeats the first sample', () => assert.equal(pointsFromSamples([0.25, 1, 0]).at(-1).y, 0.25));
test('resampling a constant point field stays constant', () => assert.deepEqual(resamplePoints([{ x: 0, y: 0.4 }, { x: 1, y: 0.4 }], 8), new Array(8).fill(0.4)));
test('resampling interpolates a line', () => close(resamplePoints([{ x: 0, y: 0 }, { x: 1, y: 1 }], 4)[1], 0.25));
test('resampling no points returns silence', () => assert.deepEqual(resamplePoints([], 4), [0, 0, 0, 0]));
test('zero harmonic count returns an empty mixer', () => assert.equal(shapeHarmonics('sine', 0).length, 0));
test('invalid harmonic numbers have no coefficient', () => assert.equal(harmonicCoefficient('square', 0), 0));
test('unknown shapes have no coefficient', () => assert.equal(harmonicCoefficient('unknown', 1), 0));

for (const shape of ['sine', 'square', 'sawtooth', 'triangle', 'clarinet']) {
  test(`${shape} samples remain finite across one cycle`, () => {
    const samples = sampleWave(shape, 64, 12, true);
    assert.equal(samples.length, 64);
    assert.ok(samples.every(Number.isFinite));
  });
  test(`${shape} normalized fundamental is unit amplitude`, () => {
    close(shapeHarmonics(shape, 8, true)[0].amplitude, 1);
  });
}
