import {
  TAU,
  PUZZLES,
  clamp,
  degreesToRadians,
  radiansToDegrees,
  shapeHarmonics,
  sampleHarmonics,
  sampleHarmonicWave,
  sampleWave,
  waveRms,
  pointsFromSamples,
  resamplePoints,
  fourierCoefficients,
  spectrumFromCoefficients,
  reconstruct,
  rmse,
  epicyclesFromCoefficients,
  cancellationSample,
  cancellationResidual,
  scoreHarmonicMatch,
  completedPuzzleCount,
  seededRandom
} from './math.js';
import { ProceduralAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvasSizes = new WeakMap();
const audio = new ProceduralAudio();
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const DRAW_MAX = 1.5;
const DRAW_Y_SCALE = 0.4;
const HARMONIC_COLORS = ['var(--teal)', 'var(--violet)', 'var(--accent)', 'var(--gold)'];

function readStoredTheme() {
  try {
    const value = localStorage.getItem('wavecraft-theme');
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

function readStoredProgress() {
  try {
    const value = JSON.parse(localStorage.getItem('wavecraft-progress') ?? '[]');
    return Array.isArray(value) ? value.filter((id) => PUZZLES.some((puzzle) => puzzle.id === id)) : [];
  } catch {
    return [];
  }
}

const state = {
  reducedMotion: motionQuery.matches,
  needsDraw: true,
  mixer: {
    shape: 'sine',
    harmonics: shapeHarmonics('sine', 8, true),
    playing: false
  },
  heroCoefficients: [],
  drawing: {
    samples: sampleWave('square', 128, 16, true),
    points: [],
    coefficients: [],
    spectrum: [],
    reconstructed: [],
    trace: [],
    error: 0,
    harmonics: 8,
    drawing: false,
    analysisQueued: false
  },
  phase: {
    degrees: 180,
    enabled: true,
    playing: false
  },
  puzzle: {
    index: 0,
    users: PUZZLES.map((puzzle) => puzzle.initial.map((entry) => ({ ...entry }))),
    completed: new Set(readStoredProgress()),
    score: null,
    targetSamples: [],
    candidateSamples: [],
    hintVisible: false,
    celebrationStart: -Infinity,
    particles: []
  }
};
state.drawing.points = pointsFromSamples(state.drawing.samples);

let colors = {};

function refreshColors() {
  const styles = getComputedStyle(document.documentElement);
  const read = (name) => styles.getPropertyValue(name).trim();
  colors = {
    ink: read('--ink'),
    muted: read('--muted'),
    faint: read('--faint'),
    line: read('--line'),
    lineStrong: read('--line-strong'),
    accent: read('--accent'),
    teal: read('--teal'),
    gold: read('--gold'),
    violet: read('--violet'),
    grid: read('--grid'),
    surface: read('--surface')
  };
}

function cssColor(value) {
  if (!value.startsWith('var(')) return value;
  const name = value.slice(4, -1).trim();
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function prepareCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pixelWidth = Math.max(1, Math.round(width * dpr));
  const pixelHeight = Math.max(1, Math.round(height * dpr));
  const previous = canvasSizes.get(canvas);
  if (!previous || previous.pixelWidth !== pixelWidth || previous.pixelHeight !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext('2d');
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);
  canvasSizes.set(canvas, { width, height, dpr, pixelWidth, pixelHeight });
  return { context, width, height };
}

function drawGrid(context, width, height, columns = 8, rows = 4) {
  context.save();
  context.strokeStyle = colors.grid;
  context.lineWidth = 1;
  context.beginPath();
  for (let index = 1; index < columns; index += 1) {
    const x = Math.round(index * width / columns) + 0.5;
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  for (let index = 1; index < rows; index += 1) {
    const y = Math.round(index * height / rows) + 0.5;
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();
  context.strokeStyle = colors.lineStrong;
  context.beginPath();
  context.moveTo(0, Math.round(height / 2) + 0.5);
  context.lineTo(width, Math.round(height / 2) + 0.5);
  context.stroke();
  context.restore();
}

function strokeWave(context, samples, box, color, maximum = DRAW_MAX, lineWidth = 2, dash = [], alpha = 1) {
  if (!samples.length) return;
  context.save();
  context.globalAlpha = alpha;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.setLineDash(dash);
  context.beginPath();
  samples.forEach((value, index) => {
    const x = box.x + (index / Math.max(1, samples.length - 1)) * box.width;
    const y = box.y + box.height / 2 - (value / maximum) * box.height * DRAW_Y_SCALE;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.stroke();
  context.restore();
}

function drawCursor(context, box, amount, value, color, maximum = DRAW_MAX) {
  if (state.reducedMotion) return;
  const x = box.x + amount * box.width;
  const y = box.y + box.height / 2 - (value / maximum) * box.height * DRAW_Y_SCALE;
  context.save();
  context.strokeStyle = color;
  context.globalAlpha = 0.35;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(x, box.y);
  context.lineTo(x, box.y + box.height);
  context.stroke();
  context.globalAlpha = 1;
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, 4, 0, TAU);
  context.fill();
  context.restore();
}

function drawEpicycleChain(context, coefficients, count, time, centerX, centerY, scale, alpha = 1) {
  const model = epicyclesFromCoefficients(coefficients, count, time);
  context.save();
  context.globalAlpha = alpha;
  model.vectors.forEach((vector, index) => {
    const startX = centerX + vector.start.x * scale;
    const startY = centerY - vector.start.y * scale;
    const endX = centerX + vector.end.x * scale;
    const endY = centerY - vector.end.y * scale;
    context.strokeStyle = index % 2 === 0 ? colors.violet : colors.teal;
    context.lineWidth = 1;
    context.globalAlpha = alpha * 0.42;
    context.beginPath();
    context.arc(startX, startY, Math.max(0.5, vector.radius * scale), 0, TAU);
    context.stroke();
    context.globalAlpha = alpha * 0.9;
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(endX, endY);
    context.stroke();
  });
  const endX = centerX + model.end.x * scale;
  const endY = centerY - model.end.y * scale;
  context.globalAlpha = alpha;
  context.fillStyle = colors.accent;
  context.beginPath();
  context.arc(endX, endY, 4.5, 0, TAU);
  context.fill();
  context.restore();
  return model;
}

function drawHero(time) {
  const canvas = $('heroCanvas');
  const { context, width, height } = prepareCanvas(canvas);
  drawGrid(context, width, height, 10, 4);
  const box = { x: 0, y: 0, width: width * 0.67, height };
  const harmonics = state.mixer.harmonics.slice(0, 5);
  harmonics.forEach((entry, index) => {
    if (entry.amplitude < 0.001) return;
    strokeWave(context, sampleHarmonicWave([entry], 180), box, cssColor(HARMONIC_COLORS[index % HARMONIC_COLORS.length]), 2.2, 1.2, [], 0.28);
  });
  const sum = sampleHarmonicWave(state.mixer.harmonics, 240);
  strokeWave(context, sum, box, colors.teal, 2.2, 3);
  context.save();
  context.strokeStyle = colors.line;
  context.beginPath();
  context.moveTo(width * 0.69, 20);
  context.lineTo(width * 0.69, height - 20);
  context.stroke();
  context.restore();
  const radius = state.heroCoefficients.reduce((sumValue, entry) => sumValue + Math.hypot(entry.re, entry.im), 0);
  const scale = Math.min(width * 0.25, height * 0.36) / Math.max(0.35, radius);
  drawEpicycleChain(context, state.heroCoefficients, 4, time * 0.22, width * 0.84, height * 0.5, scale, 0.9);
}

function drawMixer(time) {
  const { context, width, height } = prepareCanvas($('mixerCanvas'));
  drawGrid(context, width, height, 8, 4);
  const box = { x: 0, y: 0, width, height };
  state.mixer.harmonics.forEach((entry, index) => {
    if (entry.amplitude < 0.001) return;
    strokeWave(context, sampleHarmonicWave([entry], 220), box, cssColor(HARMONIC_COLORS[index % HARMONIC_COLORS.length]), 2.2, 1.25, [], 0.32);
  });
  const sum = sampleHarmonicWave(state.mixer.harmonics, 260);
  strokeWave(context, sum, box, colors.teal, 2.2, 3);
  const cursorTime = state.reducedMotion ? 0 : (time * 0.09) % 1;
  drawCursor(context, box, cursorTime, sampleHarmonics(state.mixer.harmonics, cursorTime * TAU), colors.accent, 2.2);
}

function drawDrawing() {
  const { context, width, height } = prepareCanvas($('drawCanvas'));
  drawGrid(context, width, height, 8, 4);
  const box = { x: 0, y: 0, width, height };
  strokeWave(context, state.drawing.samples, box, colors.accent, DRAW_MAX, 2.6);
  strokeWave(context, state.drawing.reconstructed, box, colors.violet, DRAW_MAX, 2, [7, 5], 0.9);
  if (state.drawing.drawing && state.drawing.points.length > 1) {
    context.save();
    context.strokeStyle = colors.ink;
    context.lineWidth = 1.5;
    context.beginPath();
    state.drawing.points.forEach((point, index) => {
      const x = point.x * width;
      const y = height / 2 - (point.y / DRAW_MAX) * height * DRAW_Y_SCALE;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
    context.restore();
  }
}

function drawEpicycles(time) {
  const { context, width, height } = prepareCanvas($('epicycleCanvas'));
  drawGrid(context, width, height, 6, 4);
  const coefficients = state.drawing.coefficients;
  const radius = coefficients.reduce((sum, entry) => sum + Math.hypot(entry.re, entry.im), 0);
  const scale = Math.min(width, height) * 0.34 / Math.max(0.2, radius);
  const centerX = width * 0.5;
  const centerY = height * 0.51;
  if (state.drawing.trace.length) {
    context.save();
    context.strokeStyle = colors.teal;
    context.globalAlpha = 0.32;
    context.lineWidth = 1.5;
    context.beginPath();
    state.drawing.trace.forEach((point, index) => {
      const x = centerX + point.x * scale;
      const y = centerY - point.y * scale;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
    context.restore();
  }
  drawEpicycleChain(context, coefficients, state.drawing.harmonics, time * 0.18, centerX, centerY, scale, 0.95);
  context.save();
  context.fillStyle = colors.muted;
  context.font = '11px monospace';
  context.textAlign = 'left';
  context.fillText(`N = ${state.drawing.harmonics}`, 12, 20);
  context.restore();
}

function drawSpectrum() {
  const { context, width, height } = prepareCanvas($('spectrumCanvas'));
  const bins = state.drawing.spectrum.slice(0, 25);
  const left = 34;
  const right = 12;
  const top = 24;
  const plotWidth = Math.max(1, width - left - right);
  const magnitudeHeight = height * 0.53;
  const phaseCenter = height * 0.82;
  context.save();
  context.font = '11px monospace';
  context.textAlign = 'left';
  context.fillStyle = colors.muted;
  context.fillText('magnitude', left, 15);
  context.fillText('phase', left, phaseCenter - 25);
  context.strokeStyle = colors.lineStrong;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(left, top + magnitudeHeight);
  context.lineTo(width - right, top + magnitudeHeight);
  context.moveTo(left, phaseCenter);
  context.lineTo(width - right, phaseCenter);
  context.stroke();
  if (!bins.length) {
    context.fillStyle = colors.muted;
    context.fillText('Draw a wave to populate the spectrum.', left, top + 30);
    context.restore();
    return;
  }
  const maximum = Math.max(0.001, ...bins.map((bin) => bin.magnitude));
  const slot = plotWidth / bins.length;
  bins.forEach((bin, index) => {
    const x = left + index * slot;
    const barHeight = (bin.magnitude / maximum) * magnitudeHeight;
    context.fillStyle = colors.teal;
    context.globalAlpha = 0.78;
    context.fillRect(x + Math.min(2, slot * 0.15), top + magnitudeHeight - barHeight, Math.max(1, slot * 0.68), barHeight);
    const phaseY = phaseCenter - (bin.phase / Math.PI) * height * 0.1;
    context.globalAlpha = 1;
    context.fillStyle = colors.accent;
    context.beginPath();
    context.arc(x + slot / 2, phaseY, 2.8, 0, TAU);
    context.fill();
    if (index % 4 === 0 || index === bins.length - 1) {
      context.fillStyle = colors.muted;
      context.textAlign = 'center';
      context.fillText(String(bin.harmonic), x + slot / 2, height - 8);
    }
  });
  context.globalAlpha = 1;
  context.strokeStyle = colors.accent;
  context.lineWidth = 1.2;
  context.beginPath();
  bins.forEach((bin, index) => {
    const x = left + index * slot + slot / 2;
    const y = phaseCenter - (bin.phase / Math.PI) * height * 0.1;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.stroke();
  context.restore();
}

function drawPhase() {
  const { context, width, height } = prepareCanvas($('phaseCanvas'));
  drawGrid(context, width, height, 8, 6);
  const phase = degreesToRadians(state.phase.degrees);
  const samples = Array.from({ length: 240 }, (_, index) => TAU * index / 240);
  const original = samples.map((t) => Math.sin(t));
  const shifted = samples.map((t) => Math.sin(t + phase));
  const sum = samples.map((t) => cancellationSample(t, phase, state.phase.enabled));
  const laneHeight = height / 3;
  const box = { x: 58, y: 0, width: Math.max(1, width - 70), height: laneHeight };
  const rows = [
    { label: 'noise', values: original, color: colors.accent },
    { label: 'shifted', values: shifted, color: colors.violet },
    { label: 'sum', values: sum, color: colors.teal }
  ];
  rows.forEach((row, index) => {
    const rowBox = { ...box, y: index * laneHeight + 8, height: laneHeight - 16 };
    context.save();
    context.fillStyle = colors.muted;
    context.font = '11px monospace';
    context.textAlign = 'left';
    context.fillText(row.label, 8, index * laneHeight + 20);
    context.strokeStyle = colors.line;
    context.beginPath();
    context.moveTo(box.x, rowBox.y + rowBox.height / 2);
    context.lineTo(box.x + box.width, rowBox.y + rowBox.height / 2);
    context.stroke();
    context.restore();
    strokeWave(context, row.values, rowBox, row.color, 2, index === 2 ? 3 : 2, index === 1 ? [6, 4] : []);
  });
}

function drawPuzzle(time) {
  const { context, width, height } = prepareCanvas($('puzzleCanvas'));
  drawGrid(context, width, height, 8, 4);
  const box = { x: 0, y: 0, width, height };
  strokeWave(context, state.puzzle.targetSamples, box, colors.accent, 1.7, 2.7, [8, 5], 0.85);
  strokeWave(context, state.puzzle.candidateSamples, box, colors.teal, 1.7, 2.7);
  if (state.puzzle.targetSamples.length && state.puzzle.candidateSamples.length) {
    const cursorTime = state.reducedMotion ? 0 : (time * 0.09) % 1;
    const index = Math.min(state.puzzle.candidateSamples.length - 1, Math.floor(cursorTime * state.puzzle.candidateSamples.length));
    drawCursor(context, box, cursorTime, state.puzzle.candidateSamples[index], colors.ink, 1.7);
  }
}

function drawCelebration(now) {
  const wrapper = $('celebration');
  if (wrapper.hidden) return;
  const { context, width, height } = prepareCanvas($('celebrationCanvas'));
  const elapsed = state.reducedMotion ? 0 : Math.max(0, (now - state.puzzle.celebrationStart) / 1000);
  if (elapsed > 2.8) {
    wrapper.hidden = true;
    return;
  }
  state.puzzle.particles.forEach((particle) => {
    const x = particle.x * width + particle.vx * elapsed * width;
    const y = particle.y * height + particle.vy * elapsed * height + 0.5 * 0.42 * elapsed * elapsed * height;
    context.save();
    context.translate(x, y);
    context.rotate(particle.rotation + elapsed * particle.spin);
    context.fillStyle = particle.color;
    context.globalAlpha = Math.max(0, 1 - elapsed / 2.8);
    context.fillRect(-particle.size / 2, -particle.size / 3, particle.size, particle.size * 0.66);
    context.restore();
  });
}

function drawAll(now) {
  const time = state.reducedMotion ? 0 : now / 1000;
  drawHero(time);
  drawMixer(time);
  drawDrawing();
  drawEpicycles(time);
  drawSpectrum();
  drawPhase();
  drawPuzzle(time);
  drawCelebration(now);
}

function requestDraw() {
  state.needsDraw = true;
}

function makeRangeControl(id, label, minimum, maximum, step, value, format, onInput) {
  const wrapper = document.createElement('label');
  wrapper.className = 'control-field';
  wrapper.htmlFor = id;
  const title = document.createElement('span');
  title.textContent = label;
  const input = document.createElement('input');
  input.id = id;
  input.type = 'range';
  input.min = String(minimum);
  input.max = String(maximum);
  input.step = String(step);
  input.value = String(value);
  input.setAttribute('aria-label', label);
  const output = document.createElement('output');
  output.htmlFor = id;
  output.textContent = format(value);
  input.addEventListener('input', () => {
    const next = Number(input.value);
    output.textContent = format(next);
    onInput(next);
  });
  wrapper.append(title, input, output);
  return wrapper;
}

function buildMixerControls() {
  const container = $('harmonicControls');
  container.replaceChildren();
  state.mixer.harmonics.forEach((entry, index) => {
    const row = document.createElement('div');
    row.className = 'harmonic-row';
    const name = document.createElement('span');
    name.className = 'harmonic-name';
    name.textContent = `H${index + 1}`;
    const amplitude = makeRangeControl(`mixer-amp-${index}`, `H${index + 1} amplitude`, 0, 1.5, 0.01, entry.amplitude, (value) => value.toFixed(2), (value) => {
      entry.amplitude = value;
      handleMixerChange();
    });
    const phase = makeRangeControl(`mixer-phase-${index}`, `H${index + 1} phase`, 0, 360, 1, radiansToDegrees(entry.phase), (value) => `${Math.round(value)} deg`, (value) => {
      entry.phase = degreesToRadians(value);
      handleMixerChange();
    });
    row.append(name, amplitude, phase);
    container.append(row);
  });
}

function updateMixerSummary() {
  const active = state.mixer.harmonics.filter((entry) => entry.amplitude > 0.001).length;
  const rms = waveRms(sampleHarmonicWave(state.mixer.harmonics, 256));
  $('mixerSummary').textContent = `${active} active / RMS ${rms.toFixed(2)}`;
}

function handleMixerChange() {
  state.mixer.shape = 'custom';
  document.querySelectorAll('[data-preset]').forEach((button) => button.setAttribute('aria-pressed', 'false'));
  state.heroCoefficients = fourierCoefficients(sampleHarmonicWave(state.mixer.harmonics, 128));
  updateMixerSummary();
  if (state.mixer.playing) audio.updateHarmonics(state.mixer.harmonics);
  requestDraw();
}

function selectMixerPreset(preset) {
  state.mixer.shape = preset;
  state.mixer.harmonics = shapeHarmonics(preset, 8, true);
  document.querySelectorAll('[data-preset]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.preset === preset));
  });
  buildMixerControls();
  handleMixerChange();
  document.querySelectorAll('[data-preset]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.preset === preset));
  });
}

function updateAudioButtons() {
  $('mixerAudio').setAttribute('aria-pressed', String(state.mixer.playing));
  $('phaseAudio').setAttribute('aria-pressed', String(state.phase.playing));
  $('mixerAudioLabel').textContent = state.mixer.playing ? 'Mute wave' : 'Play wave';
  $('phaseAudioLabel').textContent = state.phase.playing ? 'Mute cancellation' : 'Hear the cancellation';
  if (!audio.supported) {
    $('mixerAudio').disabled = true;
    $('phaseAudio').disabled = true;
    $('mixerAudioLabel').textContent = 'Audio unavailable';
    $('phaseAudioLabel').textContent = 'Audio unavailable';
  }
}

async function toggleMixerAudio() {
  if (state.mixer.playing) {
    await audio.stop();
    state.mixer.playing = false;
  } else {
    state.phase.playing = false;
    try {
      await audio.playHarmonics(state.mixer.harmonics, 220);
      state.mixer.playing = true;
    } catch {
      state.mixer.playing = false;
      $('mixerAudioLabel').textContent = 'Audio unavailable';
    }
  }
  updateAudioButtons();
}

async function togglePhaseAudio() {
  if (state.phase.playing) {
    await audio.stop();
    state.phase.playing = false;
  } else {
    state.mixer.playing = false;
    try {
      await audio.playCancellation(degreesToRadians(state.phase.degrees), state.phase.enabled);
      state.phase.playing = true;
    } catch {
      state.phase.playing = false;
      $('phaseAudioLabel').textContent = 'Audio unavailable';
    }
  }
  updateAudioButtons();
}

function makeTrace(coefficients, count) {
  if (!coefficients.length) return [];
  return Array.from({ length: 97 }, (_, index) => epicyclesFromCoefficients(coefficients, count, index / 96).end);
}

function analyzeDrawing() {
  const samples = state.drawing.samples;
  state.drawing.coefficients = fourierCoefficients(samples);
  state.drawing.spectrum = spectrumFromCoefficients(state.drawing.coefficients);
  state.drawing.reconstructed = reconstruct(samples, state.drawing.harmonics);
  state.drawing.error = rmse(samples, state.drawing.reconstructed);
  state.drawing.trace = makeTrace(state.drawing.coefficients, state.drawing.harmonics);
  $('reconstructionError').textContent = state.drawing.error.toFixed(3);
  $('spectrumSummary').textContent = `${samples.length} samples / ${state.drawing.spectrum.length} bins`;
  requestDraw();
}

function queueDrawingAnalysis() {
  if (state.drawing.analysisQueued) return;
  state.drawing.analysisQueued = true;
  requestAnimationFrame(() => {
    state.drawing.analysisQueued = false;
    analyzeDrawing();
  });
}

function setDrawingSamples(samples, message) {
  state.drawing.samples = samples;
  state.drawing.points = pointsFromSamples(samples);
  $('drawStatus').textContent = message;
  analyzeDrawing();
}

function drawingPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  const x = clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  const vertical = clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
  const y = clamp((0.5 - vertical) * DRAW_MAX / DRAW_Y_SCALE, -DRAW_MAX, DRAW_MAX);
  return { x, y };
}

function startDrawing(event) {
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  const canvas = $('drawCanvas');
  state.drawing.drawing = true;
  state.drawing.points = [drawingPoint(event, canvas)];
  state.drawing.samples = resamplePoints(state.drawing.points, 128);
  $('drawStatus').textContent = 'Drawing your cycle';
  canvas.setPointerCapture?.(event.pointerId);
  queueDrawingAnalysis();
}

function moveDrawing(event) {
  if (!state.drawing.drawing) return;
  event.preventDefault();
  const point = drawingPoint(event, $('drawCanvas'));
  const previous = state.drawing.points[state.drawing.points.length - 1];
  if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) > 0.002) {
    state.drawing.points.push(point);
    state.drawing.samples = resamplePoints(state.drawing.points, 128);
    queueDrawingAnalysis();
    requestDraw();
  }
}

function finishDrawing(event) {
  if (!state.drawing.drawing) return;
  state.drawing.drawing = false;
  state.drawing.samples = resamplePoints(state.drawing.points, 128);
  $('drawStatus').textContent = 'Cycle captured';
  analyzeDrawing();
  try {
    $('drawCanvas').releasePointerCapture?.(event.pointerId);
  } catch {
    // Pointer capture can already be released by the browser.
  }
}

function updatePhase() {
  const phase = degreesToRadians(state.phase.degrees);
  const residual = cancellationResidual(phase, state.phase.enabled);
  $('phaseShiftOutput').textContent = `${state.phase.degrees} deg`;
  $('phaseResidual').textContent = residual.toFixed(3);
  if (!state.phase.enabled) $('phaseStatus').textContent = 'Headphones bypassed';
  else if (residual < 0.0001) $('phaseStatus').textContent = 'Silence through destructive interference';
  else if (state.phase.degrees === 0) $('phaseStatus').textContent = 'Constructive interference';
  else $('phaseStatus').textContent = 'Partial cancellation';
  if (state.phase.playing) audio.updateCancellation(phase, state.phase.enabled);
  requestDraw();
}

function buildPuzzleTabs() {
  const container = $('puzzleTabs');
  container.replaceChildren();
  PUZZLES.forEach((puzzle, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'puzzle-tab';
    button.id = `puzzle-tab-${puzzle.id}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-label', `Challenge ${index + 1}: ${puzzle.title}`);
    button.textContent = String(index + 1);
    button.addEventListener('click', () => loadPuzzle(index));
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      loadPuzzle((index + direction + PUZZLES.length) % PUZZLES.length);
      $(`puzzle-tab-${PUZZLES[(index + direction + PUZZLES.length) % PUZZLES.length].id}`).focus();
    });
    container.append(button);
  });
  updatePuzzleTabs();
}

function updatePuzzleTabs() {
  document.querySelectorAll('.puzzle-tab').forEach((button, index) => {
    const puzzle = PUZZLES[index];
    const selected = index === state.puzzle.index;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    button.dataset.complete = String(state.puzzle.completed.has(puzzle.id));
  });
  $('puzzleProgress').textContent = `${completedPuzzleCount(state.puzzle.completed)} of ${PUZZLES.length} complete`;
}

function buildPuzzleControls() {
  const puzzle = PUZZLES[state.puzzle.index];
  const user = state.puzzle.users[state.puzzle.index];
  const container = $('puzzleControls');
  container.replaceChildren();
  user.forEach((entry, index) => {
    const row = document.createElement('div');
    row.className = 'harmonic-row';
    const name = document.createElement('span');
    name.className = 'harmonic-name';
    name.textContent = `H${entry.harmonic}`;
    const amplitude = makeRangeControl(`puzzle-amp-${index}`, `H${entry.harmonic} amplitude`, 0, 1.25, 0.01, entry.amplitude, (value) => value.toFixed(2), (value) => {
      entry.amplitude = value;
      updatePuzzle();
    });
    const phase = makeRangeControl(`puzzle-phase-${index}`, `H${entry.harmonic} phase`, 0, 360, 1, radiansToDegrees(entry.phase), (value) => `${Math.round(value)} deg`, (value) => {
      entry.phase = degreesToRadians(value);
      updatePuzzle();
    });
    row.append(name, amplitude, phase);
    container.append(row);
  });
  $('puzzleTitle').textContent = puzzle.title;
  $('puzzleDescription').textContent = puzzle.description;
}

function persistProgress() {
  try {
    localStorage.setItem('wavecraft-progress', JSON.stringify([...state.puzzle.completed]));
  } catch {
    // Progress remains available for this session when storage is blocked.
  }
}

function celebratePuzzle() {
  const puzzle = PUZZLES[state.puzzle.index];
  const random = seededRandom(4100 + state.puzzle.index * 97);
  const particleColors = [colors.accent, colors.teal, colors.gold, colors.violet];
  state.puzzle.particles = Array.from({ length: 42 }, (_, index) => ({
    x: 0.12 + random() * 0.76,
    y: 0.12 + random() * 0.35,
    vx: (random() - 0.5) * 0.35,
    vy: -0.2 - random() * 0.5,
    rotation: random() * TAU,
    spin: (random() - 0.5) * 8,
    size: 5 + random() * 8,
    color: particleColors[index % particleColors.length]
  }));
  state.puzzle.celebrationStart = performance.now();
  $('celebrationText').textContent = `Wave matched: ${puzzle.title}`;
  $('celebration').hidden = false;
}

function updatePuzzle(allowCelebration = true) {
  const puzzle = PUZZLES[state.puzzle.index];
  const user = state.puzzle.users[state.puzzle.index];
  const score = scoreHarmonicMatch(puzzle.target, user, 256);
  state.puzzle.score = score;
  state.puzzle.targetSamples = sampleHarmonicWave(puzzle.target, 256);
  state.puzzle.candidateSamples = sampleHarmonicWave(user, 256);
  $('puzzleScore').textContent = `${Math.round(score.matchPercent)}%`;
  $('puzzleRmse').textContent = score.rmse.toFixed(3);
  $('puzzleStars').textContent = `${score.stars} / 3`;
  const wasComplete = state.puzzle.completed.has(puzzle.id);
  if (score.complete && !wasComplete) {
    state.puzzle.completed.add(puzzle.id);
    persistProgress();
    updatePuzzleTabs();
    if (allowCelebration) celebratePuzzle();
  }
  if (score.complete) $('puzzleStatus').textContent = 'Wave matched. Try the next mystery or keep experimenting.';
  else if (wasComplete) $('puzzleStatus').textContent = 'Completed earlier. Keep experimenting with the recipe.';
  else $('puzzleStatus').textContent = 'Tune amplitude and phase to raise the match.';
  $('nextPuzzle').textContent = state.puzzle.index === PUZZLES.length - 1 ? 'First wave' : 'Next wave';
  requestDraw();
}

function loadPuzzle(index) {
  state.puzzle.index = (index + PUZZLES.length) % PUZZLES.length;
  state.puzzle.hintVisible = false;
  $('puzzleHint').hidden = true;
  $('hintButton').setAttribute('aria-expanded', 'false');
  $('hintButton').textContent = 'Show a hint';
  $('celebration').hidden = true;
  buildPuzzleControls();
  updatePuzzleTabs();
  updatePuzzle(false);
}

function applyTheme(theme, persist = true) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  $('themeToggle').setAttribute('aria-pressed', String(next === 'dark'));
  $('themeToggle').setAttribute('aria-label', `Switch to ${next === 'dark' ? 'light' : 'dark'} theme`);
  $('themeLabel').textContent = next === 'dark' ? 'Light' : 'Dark';
  document.querySelector('meta[name="theme-color"]').content = next === 'dark' ? '#0c1622' : '#f3f6fa';
  if (persist) {
    try {
      localStorage.setItem('wavecraft-theme', next);
    } catch {
      // The selected theme still applies when storage is blocked.
    }
  }
  refreshColors();
  requestDraw();
}

function bindEvents() {
  $('themeToggle').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
  document.querySelectorAll('[data-preset]').forEach((button) => {
    button.addEventListener('click', () => selectMixerPreset(button.dataset.preset));
  });
  $('mixerAudio').addEventListener('click', toggleMixerAudio);
  $('phaseAudio').addEventListener('click', togglePhaseAudio);

  const drawCanvas = $('drawCanvas');
  drawCanvas.setAttribute('aria-describedby', 'drawHelp');
  drawCanvas.addEventListener('pointerdown', startDrawing);
  drawCanvas.addEventListener('pointermove', moveDrawing, { passive: false });
  drawCanvas.addEventListener('pointerup', finishDrawing);
  drawCanvas.addEventListener('pointercancel', finishDrawing);
  drawCanvas.addEventListener('keydown', (event) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      setDrawingSamples(new Array(128).fill(0), 'Canvas cleared');
    }
  });
  document.querySelectorAll('[data-draw-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      const preset = button.dataset.drawPreset;
      setDrawingSamples(sampleWave(preset, 128, 16, true), `${preset} loaded`);
    });
  });
  $('clearDrawing').addEventListener('click', () => setDrawingSamples(new Array(128).fill(0), 'Canvas cleared'));
  $('harmonicCount').addEventListener('input', (event) => {
    state.drawing.harmonics = Number(event.target.value);
    $('harmonicCountOutput').textContent = String(state.drawing.harmonics);
    analyzeDrawing();
  });

  $('phaseShift').addEventListener('input', (event) => {
    state.phase.degrees = Number(event.target.value);
    updatePhase();
  });
  document.querySelectorAll('[data-phase]').forEach((button) => {
    button.addEventListener('click', () => {
      state.phase.degrees = Number(button.dataset.phase);
      $('phaseShift').value = button.dataset.phase;
      updatePhase();
    });
  });
  $('cancellationToggle').addEventListener('change', (event) => {
    state.phase.enabled = event.target.checked;
    updatePhase();
  });

  $('hintButton').addEventListener('click', () => {
    state.puzzle.hintVisible = !state.puzzle.hintVisible;
    const puzzle = PUZZLES[state.puzzle.index];
    $('puzzleHint').textContent = puzzle.hint;
    $('puzzleHint').hidden = !state.puzzle.hintVisible;
    $('hintButton').setAttribute('aria-expanded', String(state.puzzle.hintVisible));
    $('hintButton').textContent = state.puzzle.hintVisible ? 'Hide hint' : 'Show a hint';
  });
  $('resetPuzzle').addEventListener('click', () => {
    const puzzle = PUZZLES[state.puzzle.index];
    state.puzzle.users[state.puzzle.index] = puzzle.initial.map((entry) => ({ ...entry }));
    buildPuzzleControls();
    updatePuzzle(false);
  });
  $('nextPuzzle').addEventListener('click', () => loadPuzzle(state.puzzle.index + 1));

  window.addEventListener('resize', requestDraw, { passive: true });
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(requestDraw);
    document.querySelectorAll('canvas').forEach((canvas) => observer.observe(canvas));
  }
  motionQuery.addEventListener?.('change', (event) => {
    state.reducedMotion = event.matches;
    requestDraw();
  });
  document.addEventListener('visibilitychange', requestDraw);

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        document.querySelectorAll('.chapter-nav a').forEach((link) => {
          const active = link.getAttribute('href') === `#${entry.target.id}`;
          if (active) link.setAttribute('aria-current', 'true');
          else link.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-15% 0px -70% 0px', threshold: 0 });
    document.querySelectorAll('.chapter').forEach((chapter) => observer.observe(chapter));
  }
}

function registerOffline() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(window.location.protocol)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // The explorable remains fully usable online when registration is blocked.
    });
  });
}

function init() {
  refreshColors();
  buildMixerControls();
  state.heroCoefficients = fourierCoefficients(sampleHarmonicWave(state.mixer.harmonics, 128));
  updateMixerSummary();
  analyzeDrawing();
  updatePhase();
  buildPuzzleTabs();
  loadPuzzle(0);
  bindEvents();
  updateAudioButtons();
  applyTheme(readStoredTheme() ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'), false);
  registerOffline();
  requestDraw();
  const frame = (now) => {
    if (!document.hidden && (!state.reducedMotion || state.needsDraw)) {
      drawAll(now);
      state.needsDraw = false;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

init();
