import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUZZLES,
  puzzleById,
  nextPuzzle,
  completedPuzzleCount,
  scoreMatch,
  scoreHarmonicMatch,
  sampleHarmonicWave
} from '../src/math.js';

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
}

test('there are five playable puzzles', () => assert.equal(PUZZLES.length, 5));
test('puzzle IDs are unique', () => assert.equal(new Set(PUZZLES.map((puzzle) => puzzle.id)).size, PUZZLES.length));
test('puzzle lookup finds a known ID', () => assert.equal(puzzleById('overtone').id, 'overtone'));
test('puzzle lookup returns null for an unknown ID', () => assert.equal(puzzleById('not-a-puzzle'), null));
test('nextPuzzle returns the second puzzle', () => assert.equal(nextPuzzle(0).id, PUZZLES[1].id));
test('nextPuzzle returns null after the final puzzle', () => assert.equal(nextPuzzle(PUZZLES.length - 1), null));
test('completed count reads a Set', () => assert.equal(completedPuzzleCount(new Set(['overtone', 'odd-steps'])), 2));
test('completed count reads an array', () => assert.equal(completedPuzzleCount(['overtone', 'overtone']), 1));
test('completed count ignores unknown IDs', () => assert.equal(completedPuzzleCount(['unknown']), 0));
test('completed count can reach five', () => assert.equal(completedPuzzleCount(new Set(PUZZLES.map((puzzle) => puzzle.id))), 5));
test('exact sample match has zero RMSE', () => assert.equal(scoreMatch([1, 2], [1, 2]).rmse, 0));
test('exact sample match earns 100 percent', () => assert.equal(scoreMatch([1, 2], [1, 2]).matchPercent, 100));
test('exact sample match earns three stars', () => assert.equal(scoreMatch([1, 2], [1, 2]).stars, 3));
test('exact sample match is complete', () => assert.equal(scoreMatch([1, 2], [1, 2]).complete, true));
test('score rejects mismatched array lengths', () => assert.throws(() => scoreMatch([1], [1, 2]), RangeError));
test('empty arrays have zero error', () => assert.equal(scoreMatch([], []).rmse, 0));
test('large errors clamp match percent to zero', () => assert.equal(scoreMatch([0], [100]).matchPercent, 0));
test('a 95 percent match earns three stars', () => assert.equal(scoreMatch([0], [0.074], { scale: 1.5 }).stars, 3));
test('a 90 percent match earns two stars and completes', () => {
  const score = scoreMatch([0], [0.15], { scale: 1.5 });
  assert.equal(score.stars, 2);
  assert.equal(score.complete, true);
});
test('an 85 percent match earns two stars without completing', () => {
  const score = scoreMatch([0], [0.225], { scale: 1.5 });
  assert.equal(score.stars, 2);
  assert.equal(score.complete, false);
});
test('an 80 percent match earns one star', () => assert.equal(scoreMatch([0], [0.3], { scale: 1.5 }).stars, 1));
test('a 70 percent match earns one star', () => assert.equal(scoreMatch([0], [0.45], { scale: 1.5 }).stars, 1));
test('below 70 percent earns no stars', () => assert.equal(scoreMatch([0], [0.451], { scale: 1.5 }).stars, 0));
test('a worse candidate has a lower match percentage', () => {
  const target = [0, 1, 0, -1];
  const near = [0, 0.9, 0, -0.9];
  const far = [0, 0.2, 0, -0.2];
  assert.ok(scoreMatch(target, near).matchPercent > scoreMatch(target, far).matchPercent);
});
test('custom scoring scale is respected', () => close(scoreMatch([0], [1], { scale: 2 }).matchPercent, 50));
test('numeric scoring scale is supported', () => close(scoreMatch([0], [1], 2).matchPercent, 50));
test('exact harmonic match earns 100 percent', () => {
  const target = [{ harmonic: 1, amplitude: 0.8, phase: 0.2 }];
  assert.equal(scoreHarmonicMatch(target, target).matchPercent, 100);
});
test('harmonic scoring detects a phase error', () => {
  const target = [{ harmonic: 1, amplitude: 1, phase: 0 }];
  const candidate = [{ harmonic: 1, amplitude: 1, phase: Math.PI }];
  assert.ok(scoreHarmonicMatch(target, candidate).rmse > 1);
});
test('harmonic scoring detects an amplitude error', () => {
  const target = [{ harmonic: 1, amplitude: 1, phase: 0 }];
  const candidate = [{ harmonic: 1, amplitude: 0.5, phase: 0 }];
  close(scoreHarmonicMatch(target, candidate).rmse, Math.sqrt(0.125));
});

for (const puzzle of PUZZLES) {
  test(`${puzzle.id} target and control counts agree`, () => {
    assert.equal(puzzle.target.length, puzzle.harmonics.length);
    assert.equal(puzzle.initial.length, puzzle.harmonics.length);
  });
  test(`${puzzle.id} target uses the declared harmonic numbers`, () => {
    assert.deepEqual(puzzle.target.map((entry) => entry.harmonic), puzzle.harmonics);
  });
  test(`${puzzle.id} has a useful hint`, () => assert.ok(puzzle.hint.length > 20));
  test(`${puzzle.id} target samples are finite`, () => {
    assert.ok(sampleHarmonicWave(puzzle.target, 64).every(Number.isFinite));
  });
  test(`${puzzle.id} initial wave is not already complete`, () => {
    assert.equal(scoreHarmonicMatch(puzzle.target, puzzle.initial).complete, false);
  });
  test(`${puzzle.id} target is a completable answer`, () => {
    const score = scoreHarmonicMatch(puzzle.target, puzzle.target);
    assert.equal(score.complete, true);
    assert.equal(score.stars, 3);
  });
}
