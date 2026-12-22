import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAU,
  phaseShiftedSine,
  cancellationSample,
  cancellationResidual,
  degreesToRadians
} from '../src/math.js';

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
}

test('unshifted sine starts at zero', () => assert.equal(phaseShiftedSine(0), 0));
test('unshifted sine reaches one at pi over two', () => close(phaseShiftedSine(Math.PI / 2), 1));
test('pi shift inverts a sine peak', () => close(phaseShiftedSine(Math.PI / 2, Math.PI), -1));
test('amplitude scales a phase-shifted sine', () => close(phaseShiftedSine(Math.PI / 2, 0, 0.25), 0.25));
test('harmonic number changes the oscillation rate', () => close(phaseShiftedSine(Math.PI / 4, 0, 1, 2), 1));
test('cancellation is exactly zero at t zero and pi phase', () => assert.equal(cancellationSample(0, Math.PI, true), 0));
test('cancellation is exactly zero at an arbitrary time and pi phase', () => assert.equal(cancellationSample(0.37, Math.PI, true), 0));
test('cancellation is exactly zero at another arbitrary time', () => assert.equal(cancellationSample(2.1, Math.PI, true), 0));
test('negative pi also cancels exactly', () => assert.equal(cancellationSample(1.2, -Math.PI, true), 0));
test('pi cancellation residual is zero', () => assert.equal(cancellationResidual(Math.PI, true), 0));
test('negative pi cancellation residual is zero', () => assert.equal(cancellationResidual(-Math.PI, true), 0));
test('zero phase adds constructively at t zero', () => assert.equal(cancellationSample(0, 0, true), 0));
test('zero phase doubles a sine peak', () => close(cancellationSample(Math.PI / 2, 0, true), 2));
test('zero phase residual is sqrt two', () => close(cancellationResidual(0, true), Math.sqrt(2)));
test('disabled cancellation leaves the original peak', () => close(cancellationSample(Math.PI / 2, Math.PI, false), 1));
test('disabled cancellation residual is the original RMS', () => close(cancellationResidual(Math.PI, false), 1 / Math.sqrt(2)));
test('ninety degrees gives sine plus cosine at t zero', () => close(cancellationSample(0, Math.PI / 2, true), 1));
test('ninety degrees has nonzero residual', () => assert.ok(cancellationResidual(Math.PI / 2, true) > 0.9));
test('partial cancellation leaves a finite residual', () => assert.ok(Number.isFinite(cancellationResidual(Math.PI / 3, true))));
test('pi residual is smaller than zero phase residual', () => assert.ok(cancellationResidual(Math.PI, true) < cancellationResidual(0, true)));
test('cancellation at pi is zero across a full cycle', () => {
  for (let index = 0; index < 32; index += 1) {
    assert.equal(cancellationSample(TAU * index / 32, Math.PI, true), 0);
  }
});
test('phase shift preserves amplitude at a quarter cycle', () => close(phaseShiftedSine(Math.PI / 2, Math.PI / 2), 0));

for (const degrees of [0, 30, 45, 90, 135, 180, 270, 360]) {
  test(`cancellation residual is finite at ${degrees} degrees`, () => {
    const residual = cancellationResidual(degreesToRadians(degrees), true, 128);
    assert.ok(Number.isFinite(residual));
    assert.ok(residual >= 0);
  });
}

for (const degrees of [180, 540, -180]) {
  test(`equivalent pi phase ${degrees} degrees cancels`, () => {
    assert.equal(cancellationSample(0.73, degreesToRadians(degrees), true), 0);
  });
}
