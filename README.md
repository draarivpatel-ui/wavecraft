# WaveCraft

WaveCraft is a flagship interactive explorable about Fourier series, epicycles, and sound synthesis. It turns a mathematical idea into four playable chapters with live Canvas drawings and optional procedural sound.

## Open the explorable

The app is a static ES module site with no runtime dependencies. Serve this folder over HTTP rather than opening the HTML through `file://`.

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080` in a modern browser. The service worker in `sw.js` caches the local shell for offline visits after the first successful load.

- Live explorable: https://aariv.xyz/wavecraft/
- Source repository: https://github.com/draarivpatel-ui/wavecraft

## Play through the chapters

1. Stack eight pure sine harmonics with amplitude and phase controls. Try the Sine, Square, Sawtooth, Triangle, and Clarinet presets, then play the resulting wave with Web Audio.
2. Draw one periodic cycle with a mouse, pen, or finger. A pure JavaScript DFT and radix-2 FFT decompose it into rotating epicycles, magnitude bars, and phase markers. Change N to inspect reconstruction error and the Gibbs phenomenon.
3. Move the phase slider and toggle the inverted wave. At 180 degrees, the noise and its inverse cancel to silence.
4. Solve five Match the Mystery Wave challenges. The live RMSE score, match percentage, star rating, hints, and completion celebration respond to every adjustment.

## Deterministic media promise

All visuals and audio are 100% deterministic math, Canvas, SVG, and Web Audio API synthesis. There are zero AI-generated images or audio, zero recorded media assets, zero external runtime URLs, and zero CDN dependencies. The interface includes light and dark themes, reduced-motion support, keyboard labels, and responsive layouts for phone and desktop screens.

## Tests and checks

```sh
npm test
npm run check
```

`npm test` uses the Node built-in test runner and runs more than 100 deterministic unit tests. The tests cover forward and inverse transforms, Parseval's theorem, exact harmonic coefficients, wave sampling, epicycle reconstruction, destructive interference, and puzzle scoring. `npm run check` checks JavaScript syntax, local-only runtime references, the zero-byte `.nojekyll` file, chapter structure, documentation rules, and the absence of binary image, audio, or video assets.

For Node versions that do not accept a directory argument for the test runner, the equivalent portable command is `node --test tests/*.test.js`. The `npm run test:directory` script also exposes the directory form.

## Files

- `index.html` contains the semantic explorable and accessible controls.
- `styles.css` contains the responsive light and dark visual system.
- `src/math.js` contains the shared Fourier, waveform, interference, and scoring math.
- `src/audio.js` contains procedural Web Audio voices.
- `src/app.js` contains Canvas rendering and interaction wiring.
- `sw.js` contains the offline cache.
- `tests/` contains the deterministic unit tests.
- `scripts/check.mjs` contains the repeatable project checks.
