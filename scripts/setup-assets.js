'use strict';

// Zero-dependency asset bootstrapper for clean GitHub clones & Docker builds.
// Skips any file already present locally; downloads missing Stockfish 19 Full (95MB),
// Stockfish 19 Lite, Chess.com CEE (explanation-engine.wasm), and 61,195-entry eco.json.
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.resolve(__dirname, '..');
const ENG_DIR = path.join(ROOT, 'app', 'engine');
const DATA_DIR = path.join(ROOT, 'app', 'data');

fs.mkdirSync(ENG_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const ASSETS = [
  // 61,195 Chess.com ECO Openings (skipped on Vercel when prebuilt api/_data/eco-slim.json.gz is provided)
  ...(process.env.SKIP_ECO_DOWNLOAD === '1' ? [] : [
    {
      dest: path.join(DATA_DIR, 'eco.json'),
      urls: [
        'https://www.chess.com/bundles/app/js/engine/books/eco.json',
        'https://www.chess.com/bundles/app/js/engine/eco.json',
      ],
      minBytes: 10_000_000,
    },
  ]),
  // Chess.com Official C++/WASM Explanation Engine (CAPS2 + Game Review)
  {
    dest: path.join(ENG_DIR, 'explanation-engine.js'),
    urls: [
      'https://www.chess.com/r2/assets-chess-engine/explanation-engine/1.131.52/default/explanation-engine.js',
      'https://www.chess.com/r2/assets-chess-engine/explanation-engine/1.131.29/default/explanation-engine.js',
    ],
    minBytes: 50_000,
  },
  {
    dest: path.join(ENG_DIR, 'explanation-engine.wasm'),
    urls: [
      'https://www.chess.com/r2/assets-chess-engine/explanation-engine/1.131.52/default/explanation-engine.wasm',
      'https://www.chess.com/r2/assets-chess-engine/explanation-engine/1.131.29/default/explanation-engine.wasm',
    ],
    minBytes: 15_000_000,
  },
  // Stockfish 19 Lite (1.6MB)
  {
    dest: path.join(ENG_DIR, 'stockfish-19-lite-single-d82b9d9.js'),
    urls: ['https://www.chess.com/r2/assets-chess-engine/Stockfish/stockfish-19-lite-single-d82b9d9.js'],
    minBytes: 10_000,
  },
  {
    dest: path.join(ENG_DIR, 'stockfish-19-lite-single-d82b9d9.wasm'),
    urls: ['https://www.chess.com/r2/assets-chess-engine/Stockfish/stockfish-19-lite-single-d82b9d9.wasm'],
    minBytes: 1_000_000,
  },
  // Stockfish 19 Full Single-Threaded (95MB — skipped during Vercel slim build since Vercel uses COOP/COEP Multi-Threaded)
  ...(process.env.VERCEL_SLIM_ENGINES === '1' ? [] : [
    {
      dest: path.join(ENG_DIR, 'stockfish-19-single-39d1a77.js'),
      urls: ['https://www.chess.com/r2/assets-chess-engine/Stockfish/stockfish-19-single-39d1a77.js'],
      minBytes: 10_000,
    },
    ...Array.from({ length: 6 }, (_, i) => ({
      dest: path.join(ENG_DIR, `stockfish-19-single-39d1a77-part-${i}.wasm`),
      urls: [`https://www.chess.com/r2/assets-chess-engine/Stockfish/stockfish-19-single-39d1a77-part-${i}.wasm`],
      minBytes: 10_000_000,
    })),
  ]),
  // Stockfish 19 Full Multi-Threaded (95MB pthreads — used by live browser analysis)
  {
    dest: path.join(ENG_DIR, 'stockfish-19-e0507c9.js'),
    urls: ['https://www.chess.com/r2/assets-chess-engine/Stockfish/stockfish-19-e0507c9.js'],
    minBytes: 20_000,
  },
  ...Array.from({ length: 6 }, (_, i) => ({
    dest: path.join(ENG_DIR, `stockfish-19-e0507c9-part-${i}.wasm`),
    urls: [`https://www.chess.com/r2/assets-chess-engine/Stockfish/stockfish-19-e0507c9-part-${i}.wasm`],
    minBytes: 10_000_000,
  })),
];

function downloadUrl(url, destPath) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Cookie': 'enable_r2_assets=1',
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return downloadUrl(res.headers.location, destPath).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      const tmp = destPath + '.tmp';
      const out = fs.createWriteStream(tmp);
      let bytes = 0;
      res.on('data', (c) => { bytes += c.length; });
      res.pipe(out);
      out.on('finish', () => {
        out.close(() => {
          fs.renameSync(tmp, destPath);
          resolve(bytes);
        });
      });
      out.on('error', (err) => {
        try { fs.unlinkSync(tmp); } catch {}
        reject(err);
      });
    });
    req.on('error', reject);
    req.setTimeout(120_000, () => req.destroy(new Error('timeout')));
  });
}

(async () => {
  let ok = 0, skipped = 0, failed = 0;
  for (const item of ASSETS) {
    const name = path.relative(ROOT, item.dest);
    if (fs.existsSync(item.dest) && fs.statSync(item.dest).size >= item.minBytes) {
      skipped++;
      continue;
    }
    let done = false;
    for (const url of item.urls) {
      try {
        process.stdout.write(`Downloading ${name} ... `);
        const bytes = await downloadUrl(url, item.dest);
        if (bytes < item.minBytes) throw new Error(`File too small (${bytes} bytes)`);
        console.log(`OK (${(bytes / 1e6).toFixed(2)} MB)`);
        ok++;
        done = true;
        break;
      } catch (err) {
        console.log(`failed (${err.message})`);
      }
    }
    if (!done) {
      console.error(`ERROR: Could not download ${name}`);
      failed++;
    }
  }
  console.log(`\nAsset check complete: ${skipped} already cached, ${ok} downloaded, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
})();
