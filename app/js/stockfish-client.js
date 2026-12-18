// Chess.com Diamond Stockfish 19 WASM Engine + Authentic CAPS2 / Expected Points Game Review Engine
window.StockfishClient = (() => {
  const { Chess, pieceColor, pieceType } = window.ChessCore;

  const HAS_MULTI_THREAD = (typeof SharedArrayBuffer !== 'undefined' && Boolean(self.crossOriginIsolated));
  const LIVE_THREADS = HAS_MULTI_THREAD ? Math.min(8, Math.max(2, Math.floor((navigator.hardwareConcurrency || 8) / 2))) : 1;

  const ENGINES = {
    sf19_full: {
      id: 'sf19_full',
      label: HAS_MULTI_THREAD
        ? `Stockfish 19 Full (95MB · Đa luồng ${LIVE_THREADS}T — Mạnh nhất)`
        : 'Stockfish 19 Full (95MB — Mạnh nhất)',
      shortName: HAS_MULTI_THREAD ? `Stockfish 19 (${LIVE_THREADS}T)` : 'Stockfish 19',
      workerUrl: HAS_MULTI_THREAD
        ? '/r2/assets-chess-engine/Stockfish/stockfish-19-e0507c9.js#/r2/assets-chess-engine/Stockfish/stockfish-19-e0507c9.wasm'
        : '/r2/assets-chess-engine/Stockfish/stockfish-19-single-39d1a77.js#/r2/assets-chess-engine/Stockfish/stockfish-19-single-39d1a77.wasm',
      isMultiThread: HAS_MULTI_THREAD,
      hashMb: HAS_MULTI_THREAD ? 128 : 64,
    },
    sf19_lite: {
      id: 'sf19_lite',
      label: 'Stockfish 19 Lite (1.6MB — Tiết kiệm RAM)',
      shortName: 'Stockfish 19 Lite',
      workerUrl: '/r2/assets-chess-engine/Stockfish/stockfish-19-lite-single-d82b9d9.js#/r2/assets-chess-engine/Stockfish/stockfish-19-lite-single-d82b9d9.wasm',
      isMultiThread: false,
      hashMb: 32,
    },
    off: {
      id: 'off',
      label: 'Tắt máy chơi cờ',
      shortName: 'Tắt',
      workerUrl: null,
      isMultiThread: false,
      hashMb: 16,
    },
  };

  // Exact Chess.com Diamond strength presets (Server 8-core SF19 Full OR Browser 6-worker Parallel Pool + Chess.com CEE CAPS2)
  const REVIEW_STRENGTHS = {
    fast:     { id: 'fast',     label: 'Nhanh (~3 giây · Elo 3270)',     depth: 14, maxMs: 700,  rating: 3270 },
    standard: { id: 'standard', label: 'Tiêu chuẩn (~6 giây · Elo 3430)', depth: 16, maxMs: 1300, rating: 3430 },
    deep:     { id: 'deep',     label: 'Sâu (~14 giây · Elo 3500)',      depth: 18, maxMs: 2400, rating: 3500 },
    maximum:  { id: 'maximum',  label: 'Tối đa (~30 giây · Elo 3560)',   depth: 20, maxMs: 4200, rating: 3560 },
  };

  // Exact Chess.com classification tokens & authentic hex palette (incl. 2026 Tricky / Khó nhằn !?)
  const CLASS_META = {
    brilliant:  { key: 'brilliant',  glyph: '!!', label: 'nước đi thiên tài',    short: 'Thiên tài',  color: '#1baca6', bg: 'rgba(27,172,166,0.48)',  textCol: '#26c2a3' },
    great:      { key: 'great',      glyph: '!',  label: 'nước đi tuyệt vời',    short: 'Tuyệt',      color: '#5c8bb0', bg: 'rgba(92,139,176,0.48)',  textCol: '#74b9ff' },
    tricky:     { key: 'tricky',     glyph: '!?', label: 'nước đi khó nhằn',     short: 'Khó nhằn',   color: '#7a66f4', bg: 'rgba(122,102,244,0.45)', textCol: '#9b8aff' },
    best:       { key: 'best',       glyph: '★',  label: 'nước đi tốt nhất',     short: 'Tốt nhất',   color: '#81b64c', bg: 'rgba(129,182,76,0.42)',  textCol: '#96d156' },
    excellent:  { key: 'excellent',  glyph: '👍', label: 'nước đi xuất sắc',     short: 'Xuất sắc',   color: '#96bc4b', bg: 'rgba(150,188,75,0.38)',  textCol: '#a6cf56' },
    good:       { key: 'good',       glyph: '✓',  label: 'nước đi tốt',          short: 'Tốt',        color: '#96af8b', bg: 'rgba(150,175,139,0.35)', textCol: '#a6c29a' },
    book:       { key: 'book',       glyph: '📖', label: 'nước sách khai cuộc',  short: 'Sách',       color: '#a88865', bg: 'rgba(168,136,101,0.40)', textCol: '#d5b288' },
    forced:     { key: 'forced',     glyph: '→',  label: 'nước đi bắt buộc',     short: 'Bắt buộc',   color: '#96af8b', bg: 'rgba(150,175,139,0.36)', textCol: '#b7cca9' },
    inaccuracy: { key: 'inaccuracy', glyph: '?!', label: 'nước đi chưa chuẩn',   short: 'Chưa chuẩn', color: '#f0c15c', bg: 'rgba(240,193,92,0.44)',  textCol: '#f7c631' },
    mistake:    { key: 'mistake',    glyph: '?',  label: 'một sai lầm',          short: 'Sai lầm',    color: '#e6912c', bg: 'rgba(230,145,44,0.48)',  textCol: '#ffa43b' },
    miss:       { key: 'miss',       glyph: '✕',  label: 'bỏ lỡ cơ hội',         short: 'Bỏ lỡ',      color: '#ee6b55', bg: 'rgba(238,107,85,0.48)',  textCol: '#ff7769' },
    blunder:    { key: 'blunder',    glyph: '??', label: 'nước đi thảm họa',     short: 'Thảm họa',   color: '#ca3431', bg: 'rgba(202,52,49,0.52)',   textCol: '#ff5e5b' },
  };

  // Crisp Chess.com-style circular vector SVG icons (zero blurry emojis!)
  function renderClassIconSvg(key, size = 20) {
    const m = CLASS_META[key] || CLASS_META.good;
    const shapes = {
      brilliant:  `<text x="12" y="16.2" text-anchor="middle" fill="#fff" font-size="13" font-weight="900" font-family="Arial,sans-serif">!!</text>`,
      great:      `<text x="12" y="16.8" text-anchor="middle" fill="#fff" font-size="15" font-weight="900" font-family="Arial,sans-serif">!</text>`,
      tricky:     `<text x="12" y="16.2" text-anchor="middle" fill="#fff" font-size="12.5" font-weight="900" font-family="Arial,sans-serif">!?</text>`,
      best:       `<path d="M12 4.6l2.15 4.35 4.8.7-3.48 3.38.82 4.78L12 15.55 7.71 17.81l.82-4.78L5.05 9.65l4.8-.7z" fill="#fff"/>`,
      excellent:  `<path d="M7.5 11.2h2.3v6.8H7.5zM11 11.2l2.1-4.8c.3-.6 1.2-.5 1.4.2.2.7 0 2-.3 2.8h3.1c.9 0 1.5.8 1.3 1.7l-.9 4.5c-.2.9-.9 1.5-1.8 1.5H11v-5.9z" fill="#fff"/>`,
      good:       `<path d="M6.2 12.6l3.7 3.7 7.9-8.1-1.6-1.6-6.3 6.5-2.1-2.1z" fill="#fff"/>`,
      book:       `<path d="M5.5 7.2c1.8-.6 4.1-.4 5.9.6v8.8c-1.8-.9-4.1-1.1-5.9-.5V7.2zm13 0c-1.8-.6-4.1-.4-5.9.6v8.8c1.8-.9 4.1-1.1 5.9-.5V7.2z" fill="#fff"/>`,
      forced:     `<path d="M6 10.6h8.2l-3.1-3.1 1.5-1.5 5.6 5.6-5.6 5.6-1.5-1.5 3.1-3.1H6z" fill="#fff"/>`,
      inaccuracy: `<text x="12" y="16.2" text-anchor="middle" fill="#fff" font-size="12" font-weight="900" font-family="Arial,sans-serif">?!</text>`,
      mistake:    `<text x="12" y="16.8" text-anchor="middle" fill="#fff" font-size="15" font-weight="900" font-family="Arial,sans-serif">?</text>`,
      miss:       `<path d="M8.1 6.7L12 10.6l3.9-3.9 1.4 1.4-3.9 3.9 3.9 3.9-1.4 1.4-3.9-3.9-3.9 3.9-1.4-1.4 3.9-3.9-3.9-3.9z" fill="#fff"/>`,
      blunder:    `<text x="12" y="16.2" text-anchor="middle" fill="#fff" font-size="12.5" font-weight="900" font-family="Arial,sans-serif">??</text>`,
    };
    return `<svg class="cc-cls-svg" width="${size}" height="${size}" viewBox="0 0 24 24" style="flex-shrink:0;display:inline-block;vertical-align:middle;"><circle cx="12" cy="12" r="11.5" fill="${m.color}"/>${shapes[key] || shapes.good}</svg>`;
  }

  // Chess Figurine formatter matching Chess.com's chessglyph-v3 look (e.g. Bxd5 -> ♗xd5)
  const FIG_W = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
  const FIG_B = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };

  function sanToFigurineHtml(san, side = 'w') {
    if (!san) return '';
    const map = side === 'w' ? FIG_W : FIG_B;
    let out = san;
    // Leading piece letter (K,Q,R,B,N)
    if (map[out[0]]) {
      out = `<span class="fig-piece ${side}">${map[out[0]]}</span>` + out.slice(1);
    }
    // Promotion piece (=Q -> =♕)
    out = out.replace(/=([QRBN])/, (_, p) => `=<span class="fig-piece ${side}">${map[p]}</span>`);
    return out;
  }

  function uciPvToFigurineHtml(fen, uciMoves, maxPlies = 12) {
    const c = new Chess(fen);
    const parts = [];
    const limit = Math.min(uciMoves.length, maxPlies);
    for (let i = 0; i < limit; i++) {
      const u = uciMoves[i];
      if (!u || u.length < 4) break;
      const moveNum = c.fullmove;
      const side = c.turn;
      const mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      if (!mv) break;
      const fig = sanToFigurineHtml(mv.san, side);
      if (side === 'w') parts.push(`<span class="pv-num">${moveNum}.</span> ${fig}`);
      else if (i === 0) parts.push(`<span class="pv-num">${moveNum}...</span> ${fig}`);
      else parts.push(fig);
    }
    return parts.join(' ');
  }

  function uciPvToSan(fen, uciMoves, maxPlies = 10) {
    const c = new Chess(fen);
    const parts = [];
    const limit = Math.min(uciMoves.length, maxPlies);
    for (let i = 0; i < limit; i++) {
      const u = uciMoves[i];
      if (!u || u.length < 4) break;
      const moveNum = c.fullmove;
      const isWhite = c.turn === 'w';
      const mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      if (!mv) break;
      if (isWhite) parts.push(`${moveNum}. ${mv.san}`);
      else if (i === 0) parts.push(`${moveNum}... ${mv.san}`);
      else parts.push(mv.san);
    }
    return parts.join(' ');
  }

  const PIECE_MAT = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const PIECE_VN = { p: 'Tốt', n: 'Mã', b: 'Tượng', r: 'Xe', q: 'Hậu', k: 'Vua' };

  function totalNonKingMaterial(chess) {
    let s = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = chess.board[r][c];
      if (p) s += PIECE_MAT[pieceType(p)] || 0;
    }
    return s;
  }

  function parseInfoLine(line, turn) {
    if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
    const depthM = line.match(/\bdepth (\d+)/);
    const mpvM = line.match(/\bmultipv (\d+)/);
    const nodesM = line.match(/\bnodes (\d+)/);
    const cpM = line.match(/\bscore cp (-?\d+)/);
    const mateM = line.match(/\bscore mate (-?\d+)/);
    const wdlM = line.match(/\bwdl (\d+) (\d+) (\d+)/);
    const pvM = line.match(/\bpv (.+)$/);
    if (!depthM || !pvM) return null;

    const sign = turn === 'w' ? 1 : -1;
    const cp = cpM ? Number(cpM[1]) * sign : null;
    const mate = mateM ? Number(mateM[1]) * sign : null;
    let wdl = null;
    if (wdlM) {
      const w = Number(wdlM[1]), d = Number(wdlM[2]), l = Number(wdlM[3]);
      wdl = turn === 'w' ? [w, d, l] : [l, d, w];
    }
    const pv = pvM[1].trim().split(/\s+/);
    const scoreCp = mate !== null ? (mate > 0 ? 30000 - Math.abs(mate) : -30000 + Math.abs(mate)) : (cp ?? 0);

    return { depth: Number(depthM[1]), multipv: mpvM ? Number(mpvM[1]) : 1, nodes: nodesM ? Number(nodesM[1]) : 0, scoreCp, mate, wdl, pv };
  }

  // Chess.com Expected Points / Win Probability (0..100)
  function evalToWhiteWinPct(scoreCp, mate, wdl) {
    if (mate !== null && mate !== undefined) return mate > 0 ? 100 : 0;
    if (wdl && (wdl[0] + wdl[1] + wdl[2]) > 0) {
      return ((wdl[0] + 0.5 * wdl[1]) / (wdl[0] + wdl[1] + wdl[2])) * 100;
    }
    const clamped = Math.max(-1500, Math.min(1500, scoreCp));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
  }

  function formatEval(scoreCp, mate) {
    if (mate !== null && mate !== undefined) return (mate > 0 ? '+M' : '-M') + Math.abs(mate);
    if (Math.abs(scoreCp) >= 29000) return scoreCp > 0 ? '+M' : '-M';
    const v = scoreCp / 100;
    return (v >= 0 ? '+' : '') + v.toFixed(2);
  }

  function formatBarEval(scoreCp, mate) {
    if (mate !== null && mate !== undefined) return 'M' + Math.abs(mate);
    if (Math.abs(scoreCp) >= 29000) return 'M';
    return Math.abs(scoreCp / 100).toFixed(1);
  }

  class UCIWorker {
    constructor(engineId = 'sf19_full', opts = {}) {
      this.engineId = ENGINES[engineId]?.workerUrl ? engineId : 'sf19_full';
      this.spec = ENGINES[this.engineId];
      this.hashMb = opts.hashMb || this.spec.hashMb || 64;
      this.worker = null;
      this.ready = false;
      this.searching = false;
      this.engineName = this.spec.shortName;
      this.supportsWdl = false;
      this.supportsThreads = false;
      this._curMultiPv = null;
      this.listeners = new Set();
      this._initPromise = null;
    }

    init() {
      if (this._initPromise) return this._initPromise;
      this._initPromise = new Promise((resolve, reject) => {
        try {
          const w = new Worker(this.spec.workerUrl);
          this.worker = w;
          const onBoot = (e) => {
            const line = String(e.data || '').trim();
            if (line.startsWith('option name UCI_ShowWDL')) this.supportsWdl = true;
            if (line.startsWith('option name Threads')) this.supportsThreads = true;
            if (line === 'uciok') {
              if (this.supportsThreads && this.spec.isMultiThread && LIVE_THREADS > 1) {
                w.postMessage(`setoption name Threads value ${LIVE_THREADS}`);
              }
              if (this.supportsWdl) w.postMessage('setoption name UCI_ShowWDL value true');
              w.postMessage(`setoption name Hash value ${this.hashMb}`);
              w.postMessage('isready');
            } else if (line === 'readyok' && !this.ready) {
              this.ready = true;
              resolve(this);
            }
            for (const fn of this.listeners) fn(line);
          };
          w.onmessage = onBoot;
          w.onerror = (err) => { err.preventDefault?.(); if (!this.ready) reject(err); };
          w.postMessage('uci');
        } catch (err) {
          reject(err);
        }
      });
      return this._initPromise;
    }

    send(cmd) { if (this.worker) this.worker.postMessage(cmd); }
    onLine(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    terminate() {
      if (this.worker) { this.worker.terminate(); this.worker = null; }
      this.ready = false;
      this.searching = false;
      this._curMultiPv = null;
      this._initPromise = null;
      this.listeners.clear();
    }
  }

  let liveWorker = null;
  let liveSearchToken = 0;
  let liveUnsub = null;

  async function waitStop(worker) {
    if (!worker || !worker.searching) return;
    await new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; unsub(); resolve(); } };
      const unsub = worker.onLine((ln) => { if (ln.startsWith('bestmove ')) { worker.searching = false; finish(); } });
      worker.send('stop');
      setTimeout(() => { worker.searching = false; finish(); }, 300);
    });
  }

  async function startLiveAnalysis(fen, { engineId = 'sf19_lite', depth = 18, maxTimeSec = 10, multiPv = 3, onStatus, onUpdate, onDone } = {}) {
    const token = ++liveSearchToken;
    if (engineId === 'off' || !ENGINES[engineId]?.workerUrl) {
      stopLiveAnalysis();
      return;
    }
    const spec = ENGINES[engineId] || ENGINES.sf19_lite;
    if (!liveWorker || liveWorker.engineId !== engineId) {
      if (liveWorker) liveWorker.terminate();
      liveWorker = new UCIWorker(engineId);
      if (onStatus) onStatus(engineId === 'sf19_full' ? 'Đang tải Stockfish 19 (95MB)...' : `Đang khởi động ${spec.shortName}...`);
    }
    try { await liveWorker.init(); } catch { if (onStatus) onStatus(`Lỗi tải ${spec.shortName}`); return; }
    if (token !== liveSearchToken) return;

    if (liveUnsub) { liveUnsub(); liveUnsub = null; }
    await waitStop(liveWorker);
    if (token !== liveSearchToken) return;

    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const linesMap = new Map();
    let curDepth = 0;
    let readySeen = false;

    liveUnsub = liveWorker.onLine((line) => {
      if (token !== liveSearchToken) return;
      if (line === 'readyok' && !readySeen) {
        readySeen = true;
        liveWorker.searching = true;
        liveWorker.send(`position fen ${fen}`);
        if (maxTimeSec && maxTimeSec > 0 && maxTimeSec < 999) {
          liveWorker.send(`go movetime ${Math.round(maxTimeSec * 1000)}`);
        } else {
          liveWorker.send(`go depth ${depth}`);
        }
        return;
      }
      if (!readySeen) return;

      const parsed = parseInfoLine(line, turn);
      if (parsed) {
        curDepth = Math.max(curDepth, parsed.depth);
        parsed.sanPv = uciPvToSan(fen, parsed.pv, 14);
        parsed.figPv = uciPvToFigurineHtml(fen, parsed.pv, 14);
        parsed.bestUci = parsed.pv[0];
        linesMap.set(parsed.multipv, parsed);
        const sorted = [...linesMap.values()].sort((a, b) => a.multipv - b.multipv).slice(0, multiPv);
        if (onUpdate) onUpdate({ engineId, engineName: spec.shortName, depth: curDepth, lines: sorted, top: sorted[0] || null });
      } else if (line.startsWith('bestmove ')) {
        liveWorker.searching = false;
        const sorted = [...linesMap.values()].sort((a, b) => a.multipv - b.multipv).slice(0, multiPv);
        if (onDone) onDone({ engineId, engineName: spec.shortName, depth: curDepth, lines: sorted, top: sorted[0] || null, bestmove: line.split(' ')[1] || null });
      }
    });

    liveWorker.send(`setoption name MultiPV value ${multiPv}`);
    liveWorker.send('isready');
  }

  function stopLiveAnalysis() {
    liveSearchToken++;
    if (liveUnsub) { liveUnsub(); liveUnsub = null; }
    if (liveWorker && liveWorker.searching) liveWorker.send('stop');
  }

  let playWorker = null;
  async function getOpponentMove(fen, { engineId = 'sf19_lite', skill = 20, movetime = 450 } = {}) {
    const eid = ENGINES[engineId]?.workerUrl ? engineId : 'sf19_lite';
    if (!playWorker || playWorker.engineId !== eid) {
      if (playWorker) playWorker.terminate();
      playWorker = new UCIWorker(eid);
    }
    await playWorker.init();
    await waitStop(playWorker);

    return new Promise((resolve) => {
      let readySeen = false;
      const unsub = playWorker.onLine((line) => {
        if (line === 'readyok' && !readySeen) {
          readySeen = true;
          playWorker.searching = true;
          playWorker.send(`position fen ${fen}`);
          playWorker.send(`go movetime ${movetime}`);
          return;
        }
        if (readySeen && line.startsWith('bestmove ')) {
          playWorker.searching = false;
          unsub();
          resolve(line.split(' ')[1] || null);
        }
      });
      playWorker.send('setoption name MultiPV value 1');
      playWorker.send(`setoption name Skill Level value ${Math.max(0, Math.min(20, skill))}`);
      playWorker.send('isready');
    });
  }

  // Consistent node/depth-locked evaluation with safety timeout so scores stay crisp on both local & Vercel!
  function evalOnePosition(worker, fen, { depth = 14, nodes = 0, maxMs = 1200, multiPv = 2, ctrl = null }) {
    return new Promise((resolve) => {
      if (ctrl?.aborted) {
        resolve({ bestUci: null, lines: [], top: { scoreCp: 0, mate: null, wdl: [500, 0, 500], pv: [] }, second: null });
        return;
      }
      const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
      const linesMap = new Map();
      let readySeen = false;
      let settled = false;
      let timer = null;

      const finish = (bestUci) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        worker.searching = false;
        unsub();
        const lines = [...linesMap.values()].sort((a, b) => a.multipv - b.multipv);
        resolve({
          bestUci: (bestUci || lines[0]?.pv?.[0] || null),
          lines,
          top: lines[0] || { scoreCp: 0, mate: null, wdl: [500, 0, 500], pv: [] },
          second: lines[1] || null,
        });
      };

      const startSearch = () => {
        readySeen = true;
        worker.searching = true;
        worker.send(`position fen ${fen}`);
        worker.send(nodes > 0 ? `go nodes ${nodes}` : `go depth ${depth}`);
        timer = setTimeout(() => {
          worker._needsReadySync = true;
          if (worker.searching) worker.send('stop');
          setTimeout(() => finish(null), 350);
        }, maxMs);
      };

      const unsub = worker.onLine((line) => {
        if (ctrl?.aborted) { finish(null); return; }
        if (line === 'readyok' && !readySeen) {
          worker._needsReadySync = false;
          startSearch();
          return;
        }
        if (!readySeen) return;
        const parsed = parseInfoLine(line, turn);
        if (parsed) linesMap.set(parsed.multipv, parsed);
        else if (line.startsWith('bestmove ')) {
          finish(line.split(' ')[1]);
        }
      });

      if (worker._curMultiPv !== multiPv || worker._needsReadySync) {
        worker._curMultiPv = multiPv;
        worker.send(`setoption name MultiPV value ${multiPv}`);
        worker.send('isready');
      } else {
        startSearch();
      }
    });
  }

  let serverPoolUnavailable = (typeof location !== 'undefined' && /\.vercel\.app$/i.test(location.hostname));
  let browserReviewPool = [];
  let reviewAbortCtrl = { aborted: false, worker: null, fetchAbort: null, usingPool: false };

  function getBrowserPoolSize() {
    const cores = Number(navigator.hardwareConcurrency || 4);
    if (cores >= 8) return 6;
    if (cores >= 4) return 4;
    return 2;
  }

  async function ensureBrowserReviewPool(poolSize, ctrl) {
    while (browserReviewPool.length < poolSize) {
      browserReviewPool.push(new UCIWorker('sf19_lite', { hashMb: 16 }));
    }
    const active = browserReviewPool.slice(0, poolSize);
    // Warm worker 0 first so the 1.8MB WASM populates browser HTTP cache once before workers 1..N-1 boot in parallel!
    if (!active[0].ready) {
      await active[0].init();
      if (ctrl?.aborted) return [];
    }
    const unready = active.slice(1).filter(w => !w.ready);
    if (unready.length) {
      await Promise.all(unready.map(w => w.init()));
    }
    return active;
  }

  function cancelGameReview() {
    reviewAbortCtrl.aborted = true;
    if (reviewAbortCtrl.fetchAbort) {
      try { reviewAbortCtrl.fetchAbort.abort(); } catch {}
      reviewAbortCtrl.fetchAbort = null;
    }
    if (reviewAbortCtrl.worker) {
      reviewAbortCtrl.worker.terminate();
      reviewAbortCtrl.worker = null;
    }
    if (reviewAbortCtrl.usingPool && browserReviewPool.length) {
      for (const w of browserReviewPool) {
        try { w.terminate(); } catch {}
      }
      browserReviewPool = [];
      reviewAbortCtrl.usingPool = false;
    }
  }

  function classifySingleMove({ posBefore, posAfter, mv, beforeEv, afterEv, isBook = false, opening = null, plyIndex = 10, prevClsKey = null, engineName = 'Stockfish 19' }) {
    const side = mv.color || (posBefore.turn === 'w' ? 'w' : 'b');
    const opp = side === 'w' ? 'b' : 'w';
    const isWhite = (side === 'w');

    const wpBeforeW = evalToWhiteWinPct(beforeEv.top.scoreCp, beforeEv.top.mate, beforeEv.top.wdl);
    const wpAfterW = evalToWhiteWinPct(afterEv.top.scoreCp, afterEv.top.mate, afterEv.top.wdl);
    const wpBeforeSide = isWhite ? wpBeforeW : (100 - wpBeforeW);
    const wpAfterSide = isWhite ? wpAfterW : (100 - wpAfterW);

    const bestUci = beforeEv.bestUci || null;
    const isBestMove = Boolean(bestUci && mv.uci === bestUci);
    const wpLoss = isBestMove ? 0 : Math.max(0, wpBeforeSide - wpAfterSide);

    let bestSan = '';
    if (bestUci && bestUci.length >= 4) {
      const tmp = posBefore.clone();
      const bm = tmp.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] });
      if (bm) bestSan = bm.san;
    }
    const afterPvSan = afterEv.top?.pv?.length ? uciPvToSan(posAfter.fen(), afterEv.top.pv, 6) : '';
    const afterPvFig = afterEv.top?.pv?.length ? uciPvToFigurineHtml(posAfter.fen(), afterEv.top.pv, 6) : '';
    const bestPvSan = beforeEv.top?.pv?.length ? uciPvToSan(posBefore.fen(), beforeEv.top.pv, 6) : '';
    const bestPvFig = beforeEv.top?.pv?.length ? uciPvToFigurineHtml(posBefore.fen(), beforeEv.top.pv, 6) : '';

    const destAttacked = posAfter.isSquareAttacked(mv.tr, mv.tc, opp);
    const destDefended = posAfter.isSquareAttacked(mv.tr, mv.tc, side);
    const movedVal = PIECE_MAT[pieceType(mv.piece)] || 0;
    const capVal = mv.captured ? (PIECE_MAT[pieceType(mv.captured)] || 0) : 0;
    const genuineSacrifice = movedVal >= 3 && destAttacked && (movedVal > capVal) && (!destDefended || movedVal >= 5 || capVal === 0 || (movedVal >= 3 && capVal <= 1));

    let epGapPct = 0;
    if (beforeEv.second) {
      const wp2W = evalToWhiteWinPct(beforeEv.second.scoreCp, beforeEv.second.mate, beforeEv.second.wdl);
      const wp2Side = isWhite ? wp2W : (100 - wp2W);
      epGapPct = Math.max(0, wpBeforeSide - wp2Side);
    }

    let oppGapPct = 0;
    if (afterEv.second) {
      const oppWp1 = isWhite ? (100 - wpAfterW) : wpAfterW;
      const wpAfter2W = evalToWhiteWinPct(afterEv.second.scoreCp, afterEv.second.mate, afterEv.second.wdl);
      const oppWp2 = isWhite ? (100 - wpAfter2W) : wpAfter2W;
      oppGapPct = Math.max(0, oppWp1 - oppWp2);
    }

    const prevWasBigError = ['blunder', 'mistake'].includes(prevClsKey);
    const stAfter = posAfter.status();

    let cls;
    if (isBook) cls = CLASS_META.book;
    else if (stAfter.over && stAfter.winner === side) cls = CLASS_META.best;
    else if (genuineSacrifice && wpLoss <= 2.2 && wpAfterSide >= 52 && plyIndex >= 6) cls = CLASS_META.brilliant;
    else if ((isBestMove || wpLoss <= 0.8) && epGapPct >= 14 && wpAfterSide >= 45 && plyIndex >= 4) cls = CLASS_META.great;
    else if (!isBestMove && wpLoss >= 1.2 && wpLoss <= 9.5 && oppGapPct >= 18 && wpAfterSide >= 30 && plyIndex >= 5) cls = CLASS_META.tricky;
    else if (isBestMove || wpLoss <= 0.6) cls = CLASS_META.best;
    else if (wpLoss <= 2.2) cls = CLASS_META.excellent;
    else if (wpLoss <= 5.2) cls = CLASS_META.good;
    else if (wpLoss <= 10.5) cls = CLASS_META.inaccuracy;
    else if (prevWasBigError && wpBeforeSide >= 70 && wpLoss >= 14) cls = CLASS_META.miss;
    else if (wpLoss <= 20) cls = CLASS_META.mistake;
    else cls = CLASS_META.blunder;

    let explanation = buildCoachExplanation({ cls, mv, bestSan, wpLoss, beforeEv, afterEv, posAfter, side, engineName });
    if (isBook && opening?.n) {
      explanation = `${mv.san} là nước sách khai cuộc chuẩn (${opening.c ? opening.c + ' · ' : ''}${opening.n}).`;
    }

    return {
      ply: plyIndex + 1,
      san: mv.san,
      uci: mv.uci,
      from: mv.from,
      to: mv.to,
      side,
      cls,
      wpLoss,
      isKeyMoment: ['brilliant', 'great', 'tricky', 'blunder', 'miss', 'mistake'].includes(cls.key),
      evalAfterCp: afterEv.top.scoreCp,
      evalAfterMate: afterEv.top.mate,
      evalAfterText: formatEval(afterEv.top.scoreCp, afterEv.top.mate),
      wpAfterW,
      bestUci,
      bestSan,
      bestPvSan,
      bestPvFig,
      afterPvSan,
      afterPvFig,
      explanation,
      showMoves: [],
      markings: { arrows: [], squares: [] },
      bestAltSpeech: '',
    };
  }

  let quickEvalChain = Promise.resolve();
  let quickEvalWorker = null;

  function evalPositionQuick(fen, { nodes = 45000, maxMs = 1500, multiPv = 2 } = {}) {
    const task = async () => {
      // Reuse warm browserReviewPool[0] if already booted, otherwise maintain a dedicated lightweight sf19_lite worker
      let w = (browserReviewPool[0] && browserReviewPool[0].ready && !reviewAbortCtrl.usingPool)
        ? browserReviewPool[0]
        : quickEvalWorker;
      if (!w || !w.worker) {
        w = new UCIWorker('sf19_lite', { hashMb: 16 });
        quickEvalWorker = w;
      }
      await w.init();
      await waitStop(w);
      return evalOnePosition(w, fen, { nodes, maxMs, multiPv });
    };
    const p = quickEvalChain.then(task, task);
    quickEvalChain = p.catch(() => {});
    return p;
  }

  function gradeForAcc(acc) {
    if (acc >= 92) return CLASS_META.brilliant;
    if (acc >= 85) return CLASS_META.best;
    if (acc >= 75) return CLASS_META.excellent;
    if (acc >= 65) return CLASS_META.good;
    if (acc >= 52) return CLASS_META.inaccuracy;
    if (acc >= 40) return CLASS_META.mistake;
    return CLASS_META.blunder;
  }

  // Contextual Vietnamese Coach commentary matching real Chess.com Coach David!
  function buildCoachExplanation({ cls, mv, bestSan, wpLoss, beforeEv, afterEv, posAfter, side, engineName }) {
    const pieceName = PIECE_VN[pieceType(mv.piece)] || 'Quân';
    const opp = side === 'w' ? 'b' : 'w';
    const mateBefore = beforeEv.top?.mate;
    const mateAfter = afterEv.top?.mate;
    const sideMateBefore = mateBefore !== null && mateBefore !== undefined ? (side === 'w' ? mateBefore : -mateBefore) : null;
    const sideMateAfter = mateAfter !== null && mateAfter !== undefined ? (side === 'w' ? mateAfter : -mateAfter) : null;

    if (cls.key === 'book') return `${mv.san} là nước đi chuẩn trong lý thuyết khai cuộc Chess.com.`;
    if (cls.key === 'brilliant') {
      return `${mv.san} là nước đi thiên tài! Bạn hi sinh ${pieceName} táo bạo để phá vỡ thế trận đối thủ và nắm chắc ưu thế thắng.`;
    }
    if (cls.key === 'great') {
      return `${mv.san} là nước đi tuyệt vời — đây là nước duy nhất giúp giữ vững lợi thế quyết định trong thế cờ sắc bén này!`;
    }
    if (cls.key === 'tricky') {
      return `${mv.san} là nước đi khó nhằn (!?) — đặt bẫy chiến thuật rất khó chịu khiến đối thủ cực dễ đi sai nếu không tìm ra nước đỡ duy nhất!`;
    }
    if (mv.checkmate) return `${mv.san} — Chiếu hết tuyệt đẹp kết thúc ván cờ!`;
    if (cls.key === 'best') {
      if (mv.castle) return `${mv.san} là nước đi tốt nhất — đưa Vua vào vị trí an toàn và kết nối song Xe.`;
      if (mv.captured) return `${mv.san} là nước đi tốt nhất — ăn ${PIECE_VN[pieceType(mv.captured)]} và cải thiện thế cờ.`;
      if (mv.check) return `${mv.san} là nước chiếu tốt nhất theo ${engineName}, giữ chặt thế chủ động.`;
      return `${mv.san} là nước đi tối ưu nhất theo ${engineName}.`;
    }
    if (cls.key === 'excellent') return `${mv.san} là nước đi xuất sắc, giữ vững cấu trúc và nhịp độ trận đấu.`;
    if (cls.key === 'good') return `${mv.san} là một nước đi hợp lý${bestSan && bestSan !== mv.san ? `, dù ${bestSan} mạnh hơn đôi chút` : ''}.`;
    if (cls.key === 'miss') {
      if (sideMateBefore && sideMateBefore > 0) return `${mv.san} đã bỏ lỡ đòn chiếu hết trong ${sideMateBefore} nước! Nên đi ${bestSan}.`;
      return `${mv.san} đã bỏ lỡ cơ hội trừng phạt sai lầm của đối thủ${bestSan ? ` — ${bestSan} mang lại ưu thế áp đảo` : ''}.`;
    }
    if (cls.key === 'blunder') {
      if (sideMateAfter && sideMateAfter < 0) return `${mv.san} là nước đi thảm họa — để đối thủ chiếu hết trong ${Math.abs(sideMateAfter)} nước! Nên đi ${bestSan}.`;
      if (posAfter.isSquareAttacked(mv.tr, mv.tc, opp) && PIECE_MAT[pieceType(mv.piece)] >= 3) {
        return `${mv.san} là nước đi thảm họa — đặt ${pieceName} vào ô nguy hiểm (mất ${wpLoss.toFixed(0)}% tỷ lệ thắng). Tốt hơn là ${bestSan}.`;
      }
      return `${mv.san} là nước đi thảm họa làm mất lợi thế lớn${bestSan ? ` — ${engineName} đề xuất ${bestSan}` : ''}.`;
    }
    if (cls.key === 'mistake') {
      return `${mv.san} là một sai lầm tạo cơ hội cho đối phương phản công${bestSan ? ` — tốt hơn là ${bestSan}` : ''}.`;
    }
    return `${mv.san} hơi thiếu chính xác${bestSan ? ` — ${bestSan} kiểm soát thế trận chặt hơn` : ''}.`;
  }

  async function runGameReview(positions, sanMoves, { engineId = 'sf19_full', strengthId = 'standard', headers = {}, startFen = '', userColor = 'w', onProgress, onDone } = {}) {
    cancelGameReview();
    const resolvedEngineId = ENGINES[engineId]?.workerUrl ? engineId : 'sf19_full';
    const strength = REVIEW_STRENGTHS[strengthId] || REVIEW_STRENGTHS.standard;
    const spec = ENGINES[resolvedEngineId];
    const fetchAbort = new AbortController();
    const ctrl = { aborted: false, worker: null, fetchAbort };
    reviewAbortCtrl = ctrl;

    // Kick off Chess.com CEE WASM worker boot AND ECO book lookup in parallel (never block Stockfish!)
    const ceeBootPromise = window.CEEClient ? window.CEEClient.ensureWorker().catch(() => null) : Promise.resolve(null);
    const bookPromise = fetch('/api/eco/check-book', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ucis: sanMoves.map(m => m.uci),
        fens: positions.slice(1).map(p => p.fen()),
      }),
      signal: fetchAbort.signal,
    }).then(r => (r.ok ? r.json() : {})).catch(() => ({}));

    const totalPlies = sanMoves.length;
    let evals = null;
    let avgDepthReported = 0;
    let workersReported = 1;
    let usedBrowserParallelPool = false;

    // Build FENs & terminal position overrides
    const fens = positions.map(p => p.fen());
    const terminalFlags = positions.map((pos) => {
      const st = pos.status();
      if (!st.over) return null;
      const mateScore = st.winner === 'draw' ? 0 : (st.winner === 'w' ? 30000 : -30000);
      return {
        bestUci: null,
        lines: [],
        top: { scoreCp: mateScore, mate: st.winner === 'draw' ? null : 0, wdl: st.winner === 'draw' ? [0,1000,0] : (st.winner === 'w' ? [1000,0,0] : [0,0,1000]), pv: [] },
        second: null,
      };
    });

    // PRIMARY ENGINE PATH (Local/VPS Server): Multi-Core Server Stockfish 19 Full (95MB NNUE) Pool (8 parallel workers!)
    if (!serverPoolUnavailable) {
      try {
        const resp = await fetch('/api/diamond-eval-game', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fens, terminalFlags, engineId: resolvedEngineId, strengthId }),
          signal: fetchAbort.signal,
        });
        if (resp.status === 501 || resp.status === 404) {
          serverPoolUnavailable = true;
        } else if (resp.ok && resp.body) {
          const reader = resp.body.getReader();
          const dec = new TextDecoder('utf-8');
          let textBuf = '';
          while (true) {
            const { value, done } = await reader.read();
            if (done || ctrl.aborted) break;
            textBuf += dec.decode(value, { stream: true });
            let nl;
            while ((nl = textBuf.indexOf('\n')) !== -1) {
              const raw = textBuf.slice(0, nl).trim();
              textBuf = textBuf.slice(nl + 1);
              if (!raw) continue;
              const msg = JSON.parse(raw);
              if (msg.type === 'booting' && onProgress) {
                workersReported = msg.workers || 8;
                onProgress({
                  done: 0, total: positions.length, ply: 0,
                  engineName: `${resolvedEngineId === 'sf19_full' ? 'Stockfish 19 Full 95MB' : 'Stockfish 19 Lite'} (${workersReported} luồng)`,
                  workers: workersReported, avgDepth: 0, stage: 'booting',
                });
              } else if (msg.type === 'progress' && onProgress) {
                workersReported = msg.workers || workersReported;
                avgDepthReported = msg.avgDepth || avgDepthReported;
                onProgress({
                  done: msg.done, total: msg.total, ply: msg.done,
                  engineName: `${resolvedEngineId === 'sf19_full' ? 'Stockfish 19 Full 95MB' : 'Stockfish 19 Lite'} (${workersReported} luồng · avg d${avgDepthReported})`,
                  workers: workersReported, avgDepth: avgDepthReported, stage: 'sf19',
                });
              } else if (msg.type === 'done') {
                evals = msg.evals;
                avgDepthReported = msg.avgDepth || avgDepthReported;
                workersReported = msg.workers || workersReported;
              }
            }
          }
        }
      } catch (poolErr) {
        if (ctrl.aborted) return null;
        console.warn('[DiamondPool fallback to parallel browser pool]:', poolErr);
      }
    }

    if (ctrl.aborted) return null;

    // CLOUD / VERCEL BROWSER PATH: Parallel Multi-Worker Stockfish 19 Pool (up to 6 concurrent Web Workers — ~4-7s for 115 plies!)
    if (!evals || evals.length !== positions.length) {
      usedBrowserParallelPool = true;
      ctrl.usingPool = true;
      const poolSize = Math.min(getBrowserPoolSize(), Math.max(1, positions.length));
      const nodeBudgets = { fast: 35000, standard: 65000, deep: 160000, maximum: 360000 };
      const maxMsBudgets = { fast: 700, standard: 1300, deep: 2400, maximum: 4200 };
      const targetNodes = nodeBudgets[strengthId] || 65000;
      const posMaxMs = maxMsBudgets[strengthId] || 1300;
      workersReported = poolSize;

      if (onProgress) {
        onProgress({
          done: 0, total: positions.length, ply: 0,
          engineName: `Stockfish 19 Parallel (${poolSize} luồng)`,
          workers: poolSize, avgDepth: 0, stage: 'booting',
        });
      }

      const workers = await ensureBrowserReviewPool(poolSize, ctrl);
      if (ctrl.aborted || !workers.length) return null;

      evals = new Array(positions.length);
      let nextIdx = 0;
      let doneCount = 0;
      let dSum = 0;
      let dCnt = 0;
      let lastReportAt = 0;

      const reportProgress = (force = false) => {
        if (!onProgress || ctrl.aborted) return;
        const now = performance.now();
        if (!force && now - lastReportAt < 70 && doneCount < positions.length) return;
        lastReportAt = now;
        avgDepthReported = dCnt ? Number((dSum / dCnt).toFixed(1)) : 0;
        onProgress({
          done: doneCount,
          total: positions.length,
          ply: doneCount,
          engineName: `Stockfish 19 Parallel (${poolSize} luồng${avgDepthReported ? ` · avg d${avgDepthReported}` : ''})`,
          workers: poolSize,
          avgDepth: avgDepthReported,
          stage: 'sf19',
        });
      };

      const runSlot = async (w) => {
        while (!ctrl.aborted) {
          const i = nextIdx++;
          if (i >= positions.length) break;
          if (terminalFlags[i]) {
            evals[i] = terminalFlags[i];
          } else {
            const nLimit = i < 3 ? Math.min(20000, targetNodes) : targetNodes;
            evals[i] = await evalOnePosition(w, fens[i], { nodes: nLimit, maxMs: posMaxMs, multiPv: 2, ctrl });
            if (evals[i]?.top?.depth) { dSum += evals[i].top.depth; dCnt++; }
          }
          doneCount++;
          reportProgress(doneCount === positions.length);
        }
      };

      await Promise.all(workers.map(w => runSlot(w)));
      ctrl.usingPool = false;
      if (ctrl.aborted) return null;
      avgDepthReported = dCnt ? Number((dSum / dCnt).toFixed(1)) : 0;
    }

    if (ctrl.aborted) return null;

    const bookResp = await bookPromise;
    const bookFlags = bookResp?.bookFlags || null;
    const deepestOpening = bookResp?.deepestOpening || null;

    const engineBadgeLabel = usedBrowserParallelPool
      ? `Stockfish 19 Parallel (${workersReported}T${avgDepthReported ? ` · avg d${avgDepthReported}` : ''})`
      : (resolvedEngineId === 'sf19_full'
        ? `Stockfish 19 Full 95MB${avgDepthReported ? ` (${workersReported}T · avg d${avgDepthReported})` : ''}`
        : `${spec.shortName}${avgDepthReported ? ` (avg d${avgDepthReported})` : ''}`);

    // ==================== PRIMARY PATH: CHESS.COM OFFICIAL C++/WASM CEE (CAPS2 EXACT!) ====================
    if (window.CEEClient) {
      try {
        if (onProgress) onProgress({ done: positions.length, total: positions.length, ply: totalPlies, engineName: 'Chess.com CEE WASM (CAPS2)', stage: 'cee' });
        await ceeBootPromise;
        const cee = await window.CEEClient.computeGameReview({
          headers,
          startFen: startFen || positions[0].fen(),
          sanMoves,
          sfEvals: evals,
          userColor,
          strengthId,
        });
        if (ctrl.aborted) return null;

        if (cee && cee.playedMoves.length === totalPlies) {
          const moveReviews = [];
          for (let i = 0; i < totalPlies; i++) {
            const mv = sanMoves[i];
            const posBefore = positions[i];
            const posAfter = positions[i + 1];
            const beforeEv = evals[i];
            const afterEv = evals[i + 1];
            const ceePm = cee.playedMoves[i];
            const isWhite = (i % 2 === 0);
            const side = isWhite ? 'w' : 'b';

            const clsKey = ceePm.played?.clsKey || 'good';
            const cls = CLASS_META[clsKey] || CLASS_META.good;
            const scAfter = ceePm.played?.score || afterEv.top;
            const evalAfterCp = scAfter.scoreCp ?? afterEv.top.scoreCp ?? 0;
            const evalAfterMate = scAfter.mate ?? afterEv.top.mate ?? null;
            const wpAfterW = evalToWhiteWinPct(evalAfterCp, evalAfterMate, afterEv.top?.wdl);

            const bestUci = ceePm.bestAlt?.uci || beforeEv.bestUci || '';
            let bestSan = '';
            if (bestUci && bestUci.length >= 4) {
              const tmp = posBefore.clone();
              const bm = tmp.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] });
              if (bm) bestSan = bm.san;
            }

            const showMoves = (ceePm.played?.showMoves?.length ? ceePm.played.showMoves : ceePm.bestAlt?.showMoves) || [];
            const afterPvMoves = afterEv.top?.pv?.length ? afterEv.top.pv : (showMoves[0]?.moves?.slice(1) || []);
            const bestPvMoves = beforeEv.top?.pv?.length ? beforeEv.top.pv : (ceePm.bestAlt?.showMoves?.[0]?.moves || []);

            const afterPvSan = afterPvMoves.length ? uciPvToSan(posAfter.fen(), afterPvMoves, 6) : '';
            const afterPvFig = afterPvMoves.length ? uciPvToFigurineHtml(posAfter.fen(), afterPvMoves, 6) : '';
            const bestPvSan = bestPvMoves.length ? uciPvToSan(posBefore.fen(), bestPvMoves, 6) : '';
            const bestPvFig = bestPvMoves.length ? uciPvToFigurineHtml(posBefore.fen(), bestPvMoves, 6) : '';

            const coachText = ceePm.played?.speech || buildCoachExplanation({
              cls, mv, bestSan, wpLoss: 0, beforeEv, afterEv, posAfter, side, engineName: spec.shortName,
            });

            moveReviews.push({
              ply: i + 1,
              san: mv.san,
              uci: mv.uci,
              from: mv.from,
              to: mv.to,
              side,
              cls,
              isKeyMoment: ceePm.isKeyMoment,
              evalAfterCp,
              evalAfterMate,
              evalAfterText: formatEval(evalAfterCp, evalAfterMate),
              wpAfterW,
              bestUci,
              bestSan,
              bestPvSan,
              bestPvFig,
              afterPvSan,
              afterPvFig,
              explanation: coachText,
              showMoves,
              markings: ceePm.played?.markings || { arrows: [], squares: [] },
              bestAltSpeech: ceePm.bestAlt?.speech || '',
            });
          }

          // Map CEE report card phases to CLASS_META objects
          const mapPhaseObj = (sideKey) => {
            const out = {};
            for (const ph of ['gp0', 'gp1', 'gp2']) {
              const p = cee.phases?.[sideKey]?.[ph];
              out[ph] = p ? { acc: p.acc, cls: CLASS_META[p.clsKey] || gradeForAcc(p.acc) } : null;
            }
            return out;
          };

          // Compute skills bonus (like "+3 ★" in Chess.com Game Review) from key moves / brilliants / greats / tricky
          const calcSkillBonus = (sideKey) => {
            const c = cee.counts[sideKey];
            const bonus = (c.brilliant || 0) * 3 + (c.great || 0) * 2 + (c.tricky || 0) + Math.min(3, Math.floor((c.best || 0) / 8));
            return Math.max(0, bonus);
          };

          const resolvedOpening = (cee.ceeOpening && cee.ceeOpening.n) ? cee.ceeOpening : (deepestOpening || cee.ceeOpening);
          const graphPoints = cee.evalTicks.length === positions.length
            ? cee.evalTicks.map(t => evalToWhiteWinPct(t.score.scoreCp, t.score.mate, null))
            : evals.map(e => evalToWhiteWinPct(e.top.scoreCp, e.top.mate, e.top.wdl));

          const result = {
            source: 'CEE_WASM_1.131.52',
            engineName: `${engineBadgeLabel} + Chess.com CEE`,
            avgDepth: avgDepthReported,
            workers: workersReported,
            strengthLabel: strength.label,
            deepestOpening: resolvedOpening,
            gameSummary: cee.gameSummary,
            wAcc: cee.wAcc,
            bAcc: cee.bAcc,
            wElo: cee.wElo,
            bElo: cee.bElo,
            wSkills: calcSkillBonus('w'),
            bSkills: calcSkillBonus('b'),
            phases: { w: mapPhaseObj('w'), b: mapPhaseObj('b') },
            counts: cee.counts,
            moves: moveReviews,
            evalGraph: graphPoints,
            rawEvals: evals,
          };
          if (onDone) onDone(result);
          return result;
        }
      } catch (ceeErr) {
        console.warn('[CEE WASM fallback to JS CAPS2]:', ceeErr);
      }
    }

    // ==================== FALLBACK PATH (only if CEE WASM unavailable) ====================
    const moveReviews = [];
    const wLosses = [], bLosses = [];
    const phaseLosses = { w: { gp0: [], gp1: [], gp2: [] }, b: { gp0: [], gp1: [], gp2: [] } };
    const counts = {
      w: { brilliant:0, great:0, tricky:0, best:0, excellent:0, good:0, book:0, forced:0, inaccuracy:0, mistake:0, miss:0, blunder:0 },
      b: { brilliant:0, great:0, tricky:0, best:0, excellent:0, good:0, book:0, forced:0, inaccuracy:0, mistake:0, miss:0, blunder:0 },
    };

    for (let i = 0; i < totalPlies; i++) {
      const mv = sanMoves[i];
      const posBefore = positions[i];
      const posAfter = positions[i + 1];
      const beforeEv = evals[i];
      const afterEv = evals[i + 1];
      const isWhite = (i % 2 === 0);
      const side = isWhite ? 'w' : 'b';
      const isBook = bookFlags ? Boolean(bookFlags[i]) : false;
      const prevClsKey = i > 0 ? moveReviews[i - 1].cls.key : null;

      const mr = classifySingleMove({
        posBefore, posAfter, mv, beforeEv, afterEv,
        isBook, plyIndex: i, prevClsKey, engineName: spec.shortName,
      });

      const matLeft = totalNonKingMaterial(posAfter);
      const phaseKey = (i < 16 && matLeft >= 54) ? 'gp0' : (matLeft <= 26 ? 'gp2' : 'gp1');
      if (isWhite) { wLosses.push(mr.wpLoss); phaseLosses.w[phaseKey].push(mr.wpLoss); }
      else { bLosses.push(mr.wpLoss); phaseLosses.b[phaseKey].push(mr.wpLoss); }
      counts[side][mr.cls.key]++;
      moveReviews.push(mr);
    }

    const computeCAPS = (losses) => {
      if (!losses.length) return null;
      const sum = losses.reduce((acc, d) => acc + Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * d) - 3.1669)), 0);
      return Number((sum / losses.length).toFixed(1));
    };

    const wAcc = computeCAPS(wLosses) ?? 100;
    const bAcc = computeCAPS(bLosses) ?? 100;
    const estimateElo = (acc) => Math.round(Math.max(400, Math.min(3150, 450 + Math.pow(acc / 100, 2.3) * 2650)));

    const buildPhaseReport = (sideKey) => {
      const out = {};
      for (const ph of ['gp0', 'gp1', 'gp2']) {
        const a = computeCAPS(phaseLosses[sideKey][ph]);
        out[ph] = a === null ? null : { acc: a, cls: gradeForAcc(a) };
      }
      return out;
    };

    const result = {
      source: 'JS_FALLBACK',
      engineName: spec.shortName,
      strengthLabel: strength.label,
      deepestOpening,
      gameSummary: wAcc >= bAcc
        ? `Trắng kiểm soát trận đấu với độ chính xác ${wAcc}% so với ${bAcc}% của Đen.`
        : `Đen thi đấu chắc tay hơn với độ chính xác ${bAcc}% so với ${wAcc}% của Trắng.`,
      wAcc, bAcc,
      wElo: estimateElo(wAcc),
      bElo: estimateElo(bAcc),
      wSkills: (counts.w.brilliant || 0) * 3 + (counts.w.great || 0) * 2,
      bSkills: (counts.b.brilliant || 0) * 3 + (counts.b.great || 0) * 2,
      phases: { w: buildPhaseReport('w'), b: buildPhaseReport('b') },
      counts,
      moves: moveReviews,
      evalGraph: evals.map(e => evalToWhiteWinPct(e.top.scoreCp, e.top.mate, e.top.wdl)),
      rawEvals: evals,
    };
    if (onDone) onDone(result);
    return result;
  }

  return {
    ENGINES,
    REVIEW_STRENGTHS,
    CLASS_META,
    renderClassIconSvg,
    sanToFigurineHtml,
    uciPvToFigurineHtml,
    uciPvToSan,
    startLiveAnalysis,
    stopLiveAnalysis,
    getOpponentMove,
    evalPositionQuick,
    classifySingleMove,
    runGameReview,
    cancelGameReview,
    evalToWhiteWinPct,
    formatEval,
    formatBarEval,
  };
})();
