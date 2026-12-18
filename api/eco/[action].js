'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

let INDEX = null;

function getIndex() {
  if (INDEX) return INDEX;
  const gzPath = path.join(__dirname, '..', '_data', 'eco-slim.json.gz');
  const rawPath = path.join(__dirname, '..', '..', 'app', 'data', 'eco.json');
  let raw = [];
  if (fs.existsSync(gzPath)) {
    raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8'));
  } else if (fs.existsSync(rawPath)) {
    raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
  }

  const famMap = new Map();
  const byFen = new Map();
  const byMl = new Map();
  const nextMoves = new Map();

  const list = raw.map((e) => {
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
    if (item.f && !byFen.has(item.f)) byFen.set(item.f, item);
    if (ml && !byMl.has(ml)) byMl.set(ml, item);

    if (!famMap.has(family)) {
      famMap.set(family, {
        name: family, count: 0, ecoMin: item.c, ecoMax: item.c,
        sampleMoves: item.m, sampleMl: item.ml, sampleFen: item.f6,
      });
    }
    const fObj = famMap.get(family);
    fObj.count++;
    if (item.c && item.c < fObj.ecoMin) fObj.ecoMin = item.c;
    if (item.c && item.c > fObj.ecoMax) fObj.ecoMax = item.c;
    if (item.plies > 0 && (!fObj.sampleMl || item.plies < fObj.sampleMl.split(' ').length)) {
      fObj.sampleMoves = item.m;
      fObj.sampleMl = item.ml;
      fObj.sampleFen = item.f6;
    }

    if (ml) {
      const toks = ml.split(' ');
      let prefix = '';
      for (let i = 0; i < toks.length; i++) {
        const nextUci = toks[i];
        let cmap = nextMoves.get(prefix);
        if (!cmap) { cmap = new Map(); nextMoves.set(prefix, cmap); }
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

  const families = [...famMap.values()].sort((a, b) => b.count - a.count);
  INDEX = { list, families, byFen, byMl, nextMoves };
  return INDEX;
}

function slim(e) {
  return { id: e.id, c: e.c, n: e.n, family: e.family, m: e.m, ml: e.ml, f6: e.f6, ev: e.ev, wl: e.wl, plies: e.plies };
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const action = String(req.query?.action || '').toLowerCase();
  const idx = getIndex();

  if (action === 'families') {
    res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=3600');
    return res.status(200).end(JSON.stringify({ total: idx.list.length, familyCount: idx.families.length, families: idx.families }));
  }

  if (action === 'search') {
    const q = String(req.query?.q || '').trim().toLowerCase();
    const ecoGroup = String(req.query?.eco || '').trim().toUpperCase();
    const family = String(req.query?.family || '').trim();
    const limit = Math.min(200, Math.max(1, Number(req.query?.limit || 60)));
    const offset = Math.max(0, Number(req.query?.offset || 0));
    const matched = [];
    let totalMatched = 0;
    for (const e of idx.list) {
      if (ecoGroup && !e.c.startsWith(ecoGroup)) continue;
      if (family && e.family !== family) continue;
      if (q && !e.searchKey.includes(q)) continue;
      if (totalMatched >= offset && matched.length < limit) matched.push(slim(e));
      totalMatched++;
    }
    return res.status(200).end(JSON.stringify({ total: totalMatched, offset, limit, items: matched }));
  }

  if (action === 'tree') {
    const ml = String(req.query?.ml || '').trim();
    const current = ml && idx.byMl.has(ml) ? slim(idx.byMl.get(ml)) : null;
    const cmap = idx.nextMoves.get(ml);
    const children = cmap
      ? [...cmap.values()].sort((a, b) => b.count - a.count).slice(0, 30).map(ch => ({
          uci: ch.uci,
          variationsCount: ch.count,
          nextMl: ml ? `${ml} ${ch.uci}` : ch.uci,
          exact: idx.byMl.has(ml ? `${ml} ${ch.uci}` : ch.uci)
            ? slim(idx.byMl.get(ml ? `${ml} ${ch.uci}` : ch.uci))
            : slim(ch.bestEntry),
        }))
      : [];
    return res.status(200).end(JSON.stringify({ ml, current, children }));
  }

  if (action === 'lookup') {
    const fen = String(req.query?.fen || '').trim();
    const parts = fen.split(/\s+/);
    const fen4 = parts.slice(0, 4).join(' ');
    const fen3 = parts.slice(0, 3).join(' ');
    const found = idx.byFen.get(fen4) || idx.byFen.get(fen3) || null;
    return res.status(200).end(JSON.stringify({ found: found ? slim(found) : null }));
  }

  if (action === 'check-book') {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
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
      const byMl = idx.byMl.get(prefix) || null;
      const byFen = fen4 ? (idx.byFen.get(fen4) || idx.byFen.get(fen3) || null) : null;
      const hasChildren = idx.nextMoves.has(prefix);
      const match = byMl || byFen;
      if (match) deepestOpening = slim(match);
      const isBook = stillInBook && i < 16 && (Boolean(match) || hasChildren);
      if (!isBook) stillInBook = false;
      bookFlags.push(isBook);
    }
    return res.status(200).end(JSON.stringify({ bookFlags, deepestOpening }));
  }

  res.status(404).end(JSON.stringify({ error: 'Unknown ECO action' }));
};
