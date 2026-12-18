'use strict';

// Vercel Production Build Script:
// 1) Ensures required WASM engines & 61,195-entry eco.json exist (downloads missing files if building from GitHub)
// 2) Builds compact gzipped ECO dataset (~2.5 MB) for /api/eco/[action] Serverless Function
// 3) Populates public/ static CDN output (COOP/COEP headers enable Stockfish 19 Full 95MB Multi-Threaded in browser!)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');
const PUB_DIR = path.join(ROOT, 'public');
const API_DATA_DIR = path.join(ROOT, 'api', '_data');

const ecoGzPath = path.join(API_DATA_DIR, 'eco-slim.json.gz');
const hasPrebuiltEco = fs.existsSync(ecoGzPath) && fs.statSync(ecoGzPath).size > 500_000;

// 1. Download any missing runtime assets (no-op when already cached locally)
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'setup-assets.js')], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, VERCEL_SLIM_ENGINES: '1', SKIP_ECO_DOWNLOAD: hasPrebuiltEco ? '1' : '0' },
});

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

// 2. Build clean public/ directory
fs.rmSync(PUB_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(PUB_DIR, 'app', 'engine'), { recursive: true });
fs.mkdirSync(path.join(PUB_DIR, 'r2', 'assets-chess-engine', 'Stockfish'), { recursive: true });

// Root SPA & PWA files
for (const f of ['index.html', 'manifest.json', 'sw.js', 'icon.svg', 'icon.ico']) {
  const src = path.join(APP_DIR, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(PUB_DIR, f));
}
if (fs.existsSync(path.join(APP_DIR, 'icon.ico'))) {
  fs.copyFileSync(path.join(APP_DIR, 'icon.ico'), path.join(PUB_DIR, 'favicon.ico'));
}
fs.copyFileSync(path.join(APP_DIR, 'styles.css'), path.join(PUB_DIR, 'app', 'styles.css'));
copyDir(path.join(APP_DIR, 'js'), path.join(PUB_DIR, 'app', 'js'));

// Chess.com official Explanation Engine (CAPS2 WASM)
for (const f of ['explanation-engine.js', 'explanation-engine.wasm']) {
  const src = path.join(APP_DIR, 'engine', f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(PUB_DIR, 'app', 'engine', f));
}

// Stockfish 19 Full Multi-Threaded (95MB NNUE, 6x 15.75MB chunks) + Stockfish 19 Lite (1.8MB fallback)
const sfFiles = [
  'stockfish-19-e0507c9.js',
  ...Array.from({ length: 6 }, (_, i) => `stockfish-19-e0507c9-part-${i}.wasm`),
  'stockfish-19-lite-single-d82b9d9.js',
  'stockfish-19-lite-single-d82b9d9.wasm',
];
for (const f of sfFiles) {
  const src = path.join(APP_DIR, 'engine', f);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(PUB_DIR, 'r2', 'assets-chess-engine', 'Stockfish', f));
  }
}

// 3. Compress 61,195 ECO entries into compact api/_data/eco-slim.json.gz for fast Vercel Serverless cold starts
fs.mkdirSync(API_DATA_DIR, { recursive: true });
const ecoSrc = path.join(APP_DIR, 'data', 'eco.json');
if (fs.existsSync(ecoSrc)) {
  const raw = JSON.parse(fs.readFileSync(ecoSrc, 'utf8'));
  const slim = raw.map(e => ({
    id: e.id,
    c: e.c || '',
    n: e.n || '',
    m: e.m || '',
    ml: (e.ml || '').trim(),
    f: e.f || '',
    f6: e.f6 || '',
    ev: typeof e.ev === 'number' ? e.ev : 0,
    wl: e.wl || { w: 33, d: 34, b: 33 },
  }));
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(slim)), { level: 9 });
  fs.writeFileSync(ecoGzPath, gz);
  console.log(`[vercel-build] Compressed ${slim.length} ECO entries -> api/_data/eco-slim.json.gz (${(gz.length / 1e6).toFixed(2)} MB)`);
} else if (hasPrebuiltEco) {
  console.log(`[vercel-build] Reusing prebuilt api/_data/eco-slim.json.gz (${(fs.statSync(ecoGzPath).size / 1e6).toFixed(2)} MB)`);
}

// Print final public/ size summary
let totalBytes = 0, fileCount = 0;
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else { totalBytes += fs.statSync(p).size; fileCount++; }
  }
}
walk(PUB_DIR);
console.log(`[vercel-build] Ready! public/: ${fileCount} files, ${(totalBytes / 1e6).toFixed(2)} MB`);
