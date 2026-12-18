'use strict';

const os = require('os');
const http = require('http');
const https = require('https');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');
const { decodeTCN, encodeTCN, moveToUCI } = require('../reconstructed/tcn');
const { DiamondEnginePool } = require('./diamond-engine-pool');

const keepAliveAgent = new https.Agent({ keepAlive: true, maxSockets: 16 });

const diamondPool = new DiamondEnginePool();

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');
const SAVED_GAMES_FILE = path.join(APP_DIR, 'saved_games.json');
const ECO_FILE = path.join(APP_DIR, 'data', 'eco.json');
const PORT = Number(process.env.PORT || 4321);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

// ==================== IN-MEMORY 61,195-ENTRY CHESS.COM ECO INDEX ====================
let ECO_LIST = [];
let ECO_FAMILIES = [];
const ECO_BY_FEN = new Map();
const ECO_BY_ML = new Map();
const ECO_NEXT_MOVES = new Map(); // prefixMl -> Map(nextUci -> { uci, count, bestEntry })

function buildEcoIndex() {
  if (!fs.existsSync(ECO_FILE)) return;
  const t0 = Date.now();
  const raw = JSON.parse(fs.readFileSync(ECO_FILE, 'utf8'));
  const famMap = new Map();

  ECO_LIST = raw.map((e) => {
    const family = (e.n || '').split(':')[0].trim() || 'Other';
    const ml = (e.ml || '').trim();
    const item = {
      id: e.id,
      c: e.c || '',
      n: e.n || '',
      family,
      m: e.m || '',
      ml,
      f: e.f || '',
      f6: e.f6 || '',
      ev: typeof e.ev === 'number' ? e.ev : 0,
      wl: e.wl || { w: 33, d: 34, b: 33 },
      plies: ml ? ml.split(' ').length : 0,
      searchKey: `${e.c || ''} ${e.n || ''} ${e.m || ''}`.toLowerCase(),
    };

    if (item.f && !ECO_BY_FEN.has(item.f)) ECO_BY_FEN.set(item.f, item);
    if (ml && !ECO_BY_ML.has(ml)) ECO_BY_ML.set(ml, item);

    // Family aggregation
    if (!famMap.has(family)) {
      famMap.set(family, {
        name: family,
        count: 0,
        ecoMin: item.c,
        ecoMax: item.c,
        sampleMoves: item.m,
        sampleMl: item.ml,
        sampleFen: item.f6,
      });
    }
    const fObj = famMap.get(family);
    fObj.count++;
    if (item.c && item.c < fObj.ecoMin) fObj.ecoMin = item.c;
    if (item.c && item.c > fObj.ecoMax) fObj.ecoMax = item.c;
    // Prefer shortest canonical line as family representative
    if (item.plies > 0 && (!fObj.sampleMl || item.plies < fObj.sampleMl.split(' ').length)) {
      fObj.sampleMoves = item.m;
      fObj.sampleMl = item.ml;
      fObj.sampleFen = item.f6;
    }

    // Build prefix trie for interactive Variation Tree Explorer!
    if (ml) {
      const toks = ml.split(' ');
      let prefix = '';
      for (let i = 0; i < toks.length; i++) {
        const nextUci = toks[i];
        let cmap = ECO_NEXT_MOVES.get(prefix);
        if (!cmap) { cmap = new Map(); ECO_NEXT_MOVES.set(prefix, cmap); }
        let child = cmap.get(nextUci);
        if (!child) {
          child = { uci: nextUci, count: 0, bestEntry: item };
          cmap.set(nextUci, child);
        }
        child.count++;
        if (item.plies < child.bestEntry.plies) child.bestEntry = item;
        prefix = prefix ? `${prefix} ${nextUci}` : nextUci;
      }
    }

    return item;
  });

  ECO_FAMILIES = [...famMap.values()].sort((a, b) => b.count - a.count);
  console.log(`Indexed ${ECO_LIST.length} Chess.com ECO openings across ${ECO_FAMILIES.length} families in ${Date.now() - t0}ms`);
}

function slimEco(e) {
  return { id: e.id, c: e.c, n: e.n, family: e.family, m: e.m, ml: e.ml, f6: e.f6, ev: e.ev, wl: e.wl, plies: e.plies };
}

function safeResolve(baseDir, relPath) {
  const full = path.resolve(baseDir, relPath || '');
  if (!full.startsWith(baseDir)) return null;
  return full;
}

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

function sendJson(res, obj, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...ISOLATION_HEADERS });
  res.end(JSON.stringify(obj));
}

function sendRaw(res, data, contentType = 'text/plain; charset=utf-8', code = 200, extraHeaders = {}) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  res.writeHead(code, {
    'Content-Type': contentType,
    'Content-Length': buf.length,
    ...ISOLATION_HEADERS,
    ...extraHeaders,
  });
  res.end(buf);
}

function fetchHttpsJson(targetUrl) {
  return new Promise((resolve, reject) => {
    const req = https.get(targetUrl, {
      agent: keepAliveAgent,
      headers: {
        'User-Agent': 'learnchezz-chesscom-review/1.0',
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip, deflate',
      },
    }, (resp) => {
      if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location) {
        resp.resume();
        return fetchHttpsJson(resp.headers.location).then(resolve, reject);
      }
      const chunks = [];
      resp.on('data', chunk => { chunks.push(chunk); });
      resp.on('end', () => {
        if (resp.statusCode !== 200) return reject(new Error(`HTTP ${resp.statusCode}`));
        try {
          let buf = Buffer.concat(chunks);
          const enc = (resp.headers['content-encoding'] || '').toLowerCase();
          if (enc === 'gzip') buf = zlib.gunzipSync(buf);
          else if (enc === 'deflate') buf = zlib.inflateSync(buf);
          resolve(JSON.parse(buf.toString('utf8')));
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.setTimeout(10000, () => req.destroy(new Error('timeout')));
  });
}

function listFilesRecursive(dir, base = dir) {
  let out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFilesRecursive(p, base));
    else out.push({ path: path.relative(base, p).replace(/\\/g, '/'), size: fs.statSync(p).size });
  }
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 2e6) req.destroy(); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

buildEcoIndex();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;

  try {
    // 1. Main Streamlined Chess.com Diamond Mastery App + PWA root assets
    if (p === '/api/health') {
      return sendJson(res, {
        ok: true,
        ecoCount: ECO_LIST.length,
        familyCount: ECO_FAMILIES.length,
        poolSize: diamondPool.poolSize,
        host: HOST,
        port: PORT,
      });
    }
    if (p === '/manifest.json') {
      return sendRaw(res, fs.readFileSync(path.join(APP_DIR, 'manifest.json')), 'application/manifest+json; charset=utf-8');
    }
    if (p === '/sw.js') {
      return sendRaw(res, fs.readFileSync(path.join(APP_DIR, 'sw.js')), MIME['.js'], 200, { 'Service-Worker-Allowed': '/' });
    }
    if (p === '/icon.svg') {
      return sendRaw(res, fs.readFileSync(path.join(APP_DIR, 'icon.svg')), MIME['.svg'], 200, { 'Cache-Control': 'public, max-age=86400' });
    }
    if (p === '/favicon.ico') {
      const icoPath = path.join(APP_DIR, 'icon.ico');
      if (fs.existsSync(icoPath)) return sendRaw(res, fs.readFileSync(icoPath), MIME['.ico'], 200, { 'Cache-Control': 'public, max-age=86400' });
      return sendRaw(res, fs.readFileSync(path.join(APP_DIR, 'icon.svg')), MIME['.svg']);
    }
    if (p === '/' || p === '/index.html' || p.startsWith('/openings') || p.startsWith('/middlegame') || p.startsWith('/endgame') || p.startsWith('/analysis')) {
      return sendRaw(res, fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8'), MIME['.html']);
    }
    if (p.startsWith('/app/')) {
      const target = safeResolve(APP_DIR, p.slice('/app/'.length));
      if (!target || !fs.existsSync(target) || fs.statSync(target).isDirectory()) return sendJson(res, { error: 'Not found' }, 404);
      const ext = path.extname(target).toLowerCase();
      const extra = ext === '.wasm' ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {};
      return sendRaw(res, fs.readFileSync(target), MIME[ext] || 'application/octet-stream', 200, extra);
    }

    // 2. Smart local-first cache + transparent R2 proxy for Stockfish 19 Full (95MB Multi & Single) & Lite
    if (p.startsWith('/r2/assets-chess-engine/')) {
      const fname = path.basename(p);
      if (!/^[a-zA-Z0-9._-]+$/.test(fname)) return sendJson(res, { error: 'Bad engine file' }, 400);
      const localPath = path.join(APP_DIR, 'engine', fname);
      const ext = path.extname(fname).toLowerCase();
      const ct = MIME[ext] || 'application/octet-stream';
      const cacheHdr = { 'Cache-Control': 'public, max-age=31536000, immutable' };
      if (fs.existsSync(localPath) && fs.statSync(localPath).size > 100) {
        return sendRaw(res, fs.readFileSync(localPath), ct, 200, cacheHdr);
      }
      const upstream = 'https://www.chess.com' + p;
      const chunks = [];
      await new Promise((resolve, reject) => {
        const g = https.get(upstream, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Cookie': 'enable_r2_assets=1',
          },
        }, (resp) => {
          if (resp.statusCode !== 200) return reject(new Error('HTTP ' + resp.statusCode));
          resp.on('data', d => chunks.push(d));
          resp.on('end', resolve);
        });
        g.on('error', reject);
        g.setTimeout(120000, () => g.destroy(new Error('timeout')));
      });
      const buf = Buffer.concat(chunks);
      fs.writeFileSync(localPath, buf);
      return sendRaw(res, buf, ct, 200, cacheHdr);
    }

    // 3. ECO 61,195 Openings & Variation Tree APIs
    if (p === '/api/eco/families') {
      return sendJson(res, { total: ECO_LIST.length, familyCount: ECO_FAMILIES.length, families: ECO_FAMILIES });
    }

    if (p === '/api/eco/search') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const ecoGroup = (url.searchParams.get('eco') || '').trim().toUpperCase();
      const family = (url.searchParams.get('family') || '').trim();
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 60)));
      const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));

      const matched = [];
      let totalMatched = 0;
      for (const e of ECO_LIST) {
        if (ecoGroup && !e.c.startsWith(ecoGroup)) continue;
        if (family && e.family !== family) continue;
        if (q && !e.searchKey.includes(q)) continue;
        if (totalMatched >= offset && matched.length < limit) matched.push(slimEco(e));
        totalMatched++;
      }
      return sendJson(res, { total: totalMatched, offset, limit, items: matched });
    }

    if (p === '/api/eco/tree') {
      const ml = (url.searchParams.get('ml') || '').trim();
      const current = ml ? (ECO_BY_ML.get(ml) ? slimEco(ECO_BY_ML.get(ml)) : null) : null;
      const cmap = ECO_NEXT_MOVES.get(ml);
      const children = cmap
        ? [...cmap.values()]
            .sort((a, b) => b.count - a.count)
            .slice(0, 30)
            .map(ch => ({
              uci: ch.uci,
              variationsCount: ch.count,
              nextMl: ml ? `${ml} ${ch.uci}` : ch.uci,
              exact: ECO_BY_ML.has(ml ? `${ml} ${ch.uci}` : ch.uci)
                ? slimEco(ECO_BY_ML.get(ml ? `${ml} ${ch.uci}` : ch.uci))
                : slimEco(ch.bestEntry),
            }))
        : [];
      return sendJson(res, { ml, current, children });
    }

    if (p === '/api/eco/lookup') {
      const fen = (url.searchParams.get('fen') || '').trim();
      const parts = fen.split(/\s+/);
      const fen4 = parts.slice(0, 4).join(' ');
      const fen3 = parts.slice(0, 3).join(' ');
      const found = ECO_BY_FEN.get(fen4) || ECO_BY_FEN.get(fen3) || null;
      return sendJson(res, { found: found ? slimEco(found) : null });
    }

    if (p === '/api/eco/check-book' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req) || '{}');
      const ucis = Array.isArray(body.ucis) ? body.ucis : [];
      const fens = Array.isArray(body.fens) ? body.fens : [];
      const bookFlags = [];
      let deepestOpening = null;
      let prefix = '';
      let stillInBook = true;

      for (let i = 0; i < ucis.length; i++) {
        prefix = prefix ? `${prefix} ${ucis[i]}` : ucis[i];
        const fParts = fens[i] ? fens[i].split(/\s+/) : [];
        const fen4 = fParts.slice(0, 4).join(' ');
        const fen3 = fParts.slice(0, 3).join(' ');
        const byMl = ECO_BY_ML.get(prefix) || null;
        const byFen = fen4 ? (ECO_BY_FEN.get(fen4) || ECO_BY_FEN.get(fen3) || null) : null;
        const hasChildren = ECO_NEXT_MOVES.has(prefix);
        const match = byMl || byFen;
        if (match) deepestOpening = slimEco(match);
        // A move is a Chess.com Book move while it stays on the 61,195 ECO book tree (up to ply 16)
        const isBook = stillInBook && i < 16 && (Boolean(match) || hasChildren);
        if (!isBook) stillInBook = false;
        bookFlags.push(isBook);
      }
      return sendJson(res, { bookFlags, deepestOpening });
    }

    // 3b. Multi-core Stockfish 19 Full (95MB NNUE) Parallel Game Review Evaluation Stream (NDJSON)
    if (p === '/api/diamond-eval-game' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req) || '{}');
      const fens = Array.isArray(body.fens) ? body.fens : [];
      const terminalFlags = Array.isArray(body.terminalFlags) ? body.terminalFlags : [];
      const engineId = body.engineId === 'sf19_lite' ? 'sf19_lite' : 'sf19_full';
      const strengthId = body.strengthId || 'standard';

      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache',
        ...ISOLATION_HEADERS,
      });

      const ac = new AbortController();
      res.on('close', () => { if (!res.writableEnded) ac.abort(); });

      try {
        res.write(JSON.stringify({ type: 'booting', workers: diamondPool.poolSize, engineId }) + '\n');
        const out = await diamondPool.evaluateGamePositions({
          fens,
          terminalFlags,
          engineId,
          strengthId,
          signal: ac.signal,
          onProgress: (prog) => {
            if (!res.writableEnded) res.write(JSON.stringify({ type: 'progress', ...prog }) + '\n');
          },
        });
        if (!res.writableEnded) {
          if (out) res.write(JSON.stringify({ type: 'done', ...out }) + '\n');
          res.end();
        }
      } catch (err) {
        if (!res.writableEnded) {
          res.write(JSON.stringify({ type: 'error', error: err.message }) + '\n');
          res.end();
        }
      }
      return;
    }

    // 4. Import ANY Chess.com user's public games OR specific live game ID for Stockfish 19 + CEE Diamond Review
    if (p === '/api/chesscom-live-game') {
      const rawId = (url.searchParams.get('id') || '').trim();
      const idMatch = rawId.match(/(\d{6,})/);
      const gameId = idMatch ? idMatch[1] : '';
      if (!gameId) return sendJson(res, { error: 'ID ván đấu không hợp lệ' }, 400);
      try {
        const data = await fetchHttpsJson(`https://www.chess.com/callback/live/game/${gameId}`);
        const g = data.game || {};
        const players = data.players || {};
        const moves = decodeTCN(g.moveList || '').map((m, i) => ({ ...m, ply: i + 1, uci: moveToUCI(m) }));
        const timestamps = (g.moveTimestamps || '').split(',').filter(Boolean).map(Number);
        const wPlayer = players.bottom?.color === 'white' ? players.bottom : players.top;
        const bPlayer = players.bottom?.color === 'black' ? players.bottom : players.top;
        return sendJson(res, {
          id: g.id || gameId,
          headers: {
            ...(g.pgnHeaders || {}),
            White: wPlayer?.username || g.pgnHeaders?.White || 'White',
            Black: bPlayer?.username || g.pgnHeaders?.Black || 'Black',
            WhiteElo: String(wPlayer?.rating || g.pgnHeaders?.WhiteElo || ''),
            BlackElo: String(bPlayer?.rating || g.pgnHeaders?.BlackElo || ''),
            WhiteAvatar: wPlayer?.avatarUrl || '',
            BlackAvatar: bPlayer?.avatarUrl || '',
            TimeControl: String(g.baseTime1 ? `${g.baseTime1 / 10}+${(g.timeIncrement1 || 0) / 10}` : (g.pgnHeaders?.TimeControl || '')),
            Result: g.pgnHeaders?.Result || (g.colorOfWinner === 'white' ? '1-0' : (g.colorOfWinner === 'black' ? '0-1' : '1/2-1/2')),
          },
          baseTimeSec: g.baseTime1 ? g.baseTime1 / 10 : 600,
          incrementSec: g.timeIncrement1 ? g.timeIncrement1 / 10 : 0,
          resultMessage: g.resultMessage || '',
          plyCount: g.plyCount || moves.length,
          moveList: g.moveList || '',
          moves,
          timestamps,
        });
      } catch (err) {
        return sendJson(res, { error: `Không tải được ván #${gameId}: ${err.message}` }, 502);
      }
    }

    if (p === '/api/chesscom-player-games') {
      const user = (url.searchParams.get('username') || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!user) return sendJson(res, { error: 'Thiếu username' }, 400);
      try {
        const now = new Date();
        const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
        const curMonthUrl = `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/${ym}`;
        const curMonthPromise = fetchHttpsJson(curMonthUrl).catch(() => null);
        const arch = await fetchHttpsJson(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`);
        const list = arch.archives || [];
        if (!list.length) return sendJson(res, { username: user, games: [] });
        const latestUrl = list[list.length - 1];
        const gamesData = latestUrl.endsWith(`/${ym}`)
          ? ((await curMonthPromise) || (await fetchHttpsJson(latestUrl)))
          : await fetchHttpsJson(latestUrl);
        let games = gamesData.games || [];
        if (games.length < 10 && list.length >= 2) {
          try {
            const prev = await fetchHttpsJson(list[list.length - 2]);
            games = [...(prev.games || []), ...games];
          } catch {}
        }
        const slimGames = games.slice(-20).reverse().map((g) => ({
          url: g.url || '',
          time_class: g.time_class || 'live',
          time_control: g.time_control || '',
          end_time: g.end_time || 0,
          tcn: g.tcn || '',
          pgn: g.pgn || '',
          white: { username: g.white?.username || 'White', rating: g.white?.rating || 0, result: g.white?.result || '' },
          black: { username: g.black?.username || 'Black', rating: g.black?.rating || 0, result: g.black?.result || '' },
        }));
        return sendJson(res, { username: user, archive: latestUrl, games: slimGames });
      } catch (err) {
        return sendJson(res, { error: `Không tải được ván đấu của "${user}": ${err.message}` }, 502);
      }
    }

    // 5. Local Saved Games + Archived Magnus Carlsen games for Analysis
    if (p === '/api/saved-games') {
      const readSaved = () => fs.existsSync(SAVED_GAMES_FILE) ? JSON.parse(fs.readFileSync(SAVED_GAMES_FILE, 'utf8')) : [];
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req) || '{}');
        const list = readSaved();
        list.unshift({ ...body, savedAt: new Date().toISOString() });
        fs.writeFileSync(SAVED_GAMES_FILE, JSON.stringify(list.slice(0, 50), null, 2));
        return sendJson(res, { ok: true, count: list.length });
      }
      return sendJson(res, { games: readSaved() });
    }

    if (p === '/api/magnus-games') {
      const mgPath = path.join(ROOT, 'raw', 'api', 'magnus_latest_games.json');
      if (!fs.existsSync(mgPath)) return sendJson(res, { games: [] });
      return sendRaw(res, fs.readFileSync(mgPath, 'utf8'), MIME['.json']);
    }

    if (p === '/api/live-game') {
      const lgPath = path.join(ROOT, 'raw', 'api', 'callback_live_game_189746760962.json');
      if (!fs.existsSync(lgPath)) return sendJson(res, { id: 'default', headers: {}, moves: [], timestamps: [] });
      const g = JSON.parse(fs.readFileSync(lgPath, 'utf8')).game;
      const moves = decodeTCN(g.moveList).map((m, i) => ({ ...m, ply: i + 1, uci: moveToUCI(m) }));
      const timestamps = (g.moveTimestamps || '').split(',').filter(Boolean).map(Number);
      return sendJson(res, {
        id: g.id, headers: g.pgnHeaders, tournament: g.tournament,
        resultMessage: g.resultMessage, plyCount: g.plyCount, moveList: g.moveList, moves, timestamps,
      });
    }

    // 6. Reverse Engineering Explorer still accessible at /re
    if (p === '/re' || p === '/re/') {
      return sendRaw(res, fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), MIME['.html']);
    }
    if (p === '/api/summary') {
      const protos = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-recovered', 'protos_catalog.json'), 'utf8'));
      const routes = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-recovered', 'symfony_fos_routes.json'), 'utf8'));
      const flags = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-recovered', 'feature_flags.json'), 'utf8'));
      const sigs = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-recovered', 'browser_extension_signatures.json'), 'utf8'));
      const cometd = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-recovered', 'cometd_message_types.json'), 'utf8'));
      const formatted = listFilesRecursive(path.join(ROOT, 'src-recovered', 'formatted'));
      const rawBundles = listFilesRecursive(path.join(ROOT, 'raw', 'bundles'));
      const rawPages = listFilesRecursive(path.join(ROOT, 'raw', 'pages')).filter(f => f.path.endsWith('.html'));
      return sendJson(res, {
        counts: {
          protos: protos.length, protoServices: protos.reduce((acc, x) => acc + x.services.length, 0),
          routes: routes.count, flags: flags.count, signatures: sigs.count, cometdTypes: cometd.count,
          formattedJs: formatted.length, rawBundles: rawBundles.length, rawPages: rawPages.length,
        },
        protos, routes: routes.routes, flags: flags.flags,
        signatures: sigs.signatures, cometdTypes: cometd.types, formatted, rawBundles, rawPages,
      });
    }
    if (p === '/api/proto') {
      const target = safeResolve(path.join(ROOT, 'src-recovered', 'protos'), url.searchParams.get('file') || '');
      if (!target || !fs.existsSync(target)) return sendJson(res, { error: 'Not found' }, 404);
      return sendRaw(res, fs.readFileSync(target, 'utf8'));
    }
    if (p === '/api/formatted') {
      const target = safeResolve(path.join(ROOT, 'src-recovered', 'formatted'), url.searchParams.get('file') || '');
      if (!target || !fs.existsSync(target)) return sendJson(res, { error: 'Not found' }, 404);
      return sendRaw(res, fs.readFileSync(target, 'utf8'));
    }
    if (p === '/api/readme') return sendRaw(res, fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8'));
    if (p === '/api/tcn/decode') {
      const tcn = url.searchParams.get('tcn') || '';
      try {
        const moves = decodeTCN(tcn).map((m, i) => ({ ...m, ply: i + 1, uci: moveToUCI(m) }));
        return sendJson(res, { ok: true, count: moves.length, roundTripMatch: encodeTCN(moves) === tcn, moves });
      } catch (e) { return sendJson(res, { ok: false, error: e.message }, 400); }
    }

    sendJson(res, { error: 'Not found' }, 404);
  } catch (err) {
    sendJson(res, { error: String(err) }, 500);
  }
});

server.listen(PORT, HOST, () => {
  const lanIps = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const iface of (list || [])) {
      if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254.')) {
        lanIps.push(iface.address);
      }
    }
  }
  console.log(`Chess.com Diamond Mastery (Stockfish 19 Full + 61,195 Openings) listening on:`);
  console.log(`  Local : http://localhost:${PORT}`);
  if (HOST === '0.0.0.0' && lanIps.length) {
    for (const ip of lanIps) console.log(`  LAN   : http://${ip}:${PORT}`);
  }
});
