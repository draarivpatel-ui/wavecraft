import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const failures = [];
const checked = { runtime: 0, syntax: 0, media: 0 };

function check(condition, message) {
  if (!condition) failures.push(message);
}

function walk(directory) {
  const output = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (['.git', 'node_modules', '.impeccable', '.codex'].includes(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) output.push(...walk(path));
    else output.push(path);
  }
  return output;
}

const files = walk(root);
const runtimeFiles = files.filter((file) => {
  const name = relative(root, file).replaceAll('\\', '/');
  return name === 'index.html' || name === 'styles.css' || name === 'sw.js' || name.startsWith('src/');
});
const syntaxFiles = files.filter((file) => ['.js', '.mjs'].includes(extname(file)));
const mediaExtensions = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.mp3', '.wav', '.ogg', '.m4a', '.mp4', '.webm', '.mov']);
const mediaFiles = files.filter((file) => mediaExtensions.has(extname(file).toLowerCase()));

check(existsSync(join(root, '.nojekyll')), '.nojekyll is missing.');
if (existsSync(join(root, '.nojekyll'))) {
  check(statSync(join(root, '.nojekyll')).size === 0, '.nojekyll must be zero bytes.');
}

for (const file of runtimeFiles) {
  checked.runtime += 1;
  const source = readFileSync(file, 'utf8');
  const name = relative(root, file);
  check(!/https?:\/\//i.test(source), `${name} contains an external runtime URL.`);
  check(!/(?:src|href)\s*=\s*["']\/\//i.test(source), `${name} contains a protocol-relative resource.`);
}

for (const file of syntaxFiles) {
  checked.syntax += 1;
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  check(result.status === 0, `${relative(root, file)} failed syntax checking: ${result.stderr || result.stdout}`);
}

checked.media = mediaFiles.length;
check(mediaFiles.length === 0, `Binary image, audio, or video assets are not allowed: ${mediaFiles.map((file) => relative(root, file)).join(', ')}`);

const html = readFileSync(join(root, 'index.html'), 'utf8');
for (const id of ['chapter-1', 'chapter-2', 'chapter-3', 'chapter-4']) {
  check(html.includes(`id="${id}"`), `index.html is missing ${id}.`);
}
check((html.match(/<canvas\b/g) ?? []).length >= 7, 'index.html needs the interactive Canvas scopes.');
check(html.includes('type="module"'), 'index.html should load the local ES module app.');

const readmePath = join(root, 'README.md');
check(existsSync(readmePath), 'README.md is missing.');
if (existsSync(readmePath)) {
  const readme = readFileSync(readmePath, 'utf8');
  check(!/[\u2013\u2014]/.test(readme), 'README.md contains an en dash or em dash.');
  check(!/\/Users\//.test(readme), 'README.md contains a local home path.');
  check(readme.includes('https://aariv.xyz/wavecraft/'), 'README.md is missing the live URL.');
  check(readme.includes('https://github.com/draarivpatel-ui/wavecraft'), 'README.md is missing the repo URL.');
  check(/deterministic/i.test(readme), 'README.md should describe deterministic generation.');
  check(/Web Audio/i.test(readme), 'README.md should mention Web Audio.');
  check(/zero AI-generated images or audio/i.test(readme), 'README.md should state zero AI-generated images or audio.');
}

if (existsSync(join(root, '.git'))) {
  const result = spawnSync('git', ['log', '-1', '--format=%B'], { cwd: root, encoding: 'utf8' });
  if (result.status === 0) {
    check(!/co-authored-by/i.test(result.stdout), 'The HEAD commit contains a co-author trailer.');
  }
}

if (failures.length) {
  failures.forEach((failure) => console.error(`FAIL ${failure}`));
  console.error(`Check failed with ${failures.length} issue${failures.length === 1 ? '' : 's'}.`);
  process.exitCode = 1;
} else {
  console.log(`PASS syntax: ${checked.syntax} JavaScript files.`);
  console.log(`PASS local-only runtime: ${checked.runtime} files, zero external URLs.`);
  console.log('PASS .nojekyll: present and zero bytes.');
  console.log(`PASS procedural media: ${checked.media} binary image, audio, or video assets.`);
  console.log('PASS documentation and chapter structure.');
}
