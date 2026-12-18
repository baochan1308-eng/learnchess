// Chess.com Official C++/WASM Explanation Engine (CEE v1.131.52) Browser Worker Client
// Runs real Chess.com explanation-engine.wasm locally via Protobuf RPCs (CreateNewGame, AddEvaluations, GetGameReview)
window.CEEClient = (() => {
  const WORKER_URL = '/app/engine/explanation-engine.js#/app/engine/explanation-engine.wasm';

  // Exact Chess.com MoveClassification enum -> UI key
  const CLS_ENUM_TO_KEY = {
    1: 'book',
    2: 'brilliant',
    3: 'great',
    4: 'best',
    5: 'excellent',
    6: 'good',
    7: 'inaccuracy',
    8: 'mistake',
    9: 'blunder',
    10: 'miss',
    11: 'forced',
    20: 'tricky',
  };

  const MARK_COLOR_MAP = {
    1: 'rgba(235, 97, 80, 0.85)',   // RED
    2: 'rgba(92, 139, 176, 0.88)',  // BLUE
    3: 'rgba(129, 182, 76, 0.88)',  // GREEN
    4: 'rgba(255, 170, 0, 0.88)',   // ORANGE
    5: 'rgba(27, 172, 166, 0.92)',  // BRILLIANT TEAL
  };

  const PROMO_TO_ENUM = { n: 1, b: 2, r: 3, q: 4 };
  const ENUM_TO_PROMO = { 1: 'n', 2: 'b', 3: 'r', 4: 'q' };

  const textEnc = new TextEncoder();
  const textDec = new TextDecoder('utf-8');

  // ==================== COMPACT PROTOBUF WIRE CODEC ====================
  function encodeVarint(num) {
    const out = [];
    let v = BigInt(num);
    if (v < 0n) v = BigInt.asUintN(64, v);
    do {
      let b = Number(v & 0x7fn);
      v >>= 7n;
      if (v > 0n) b |= 0x80;
      out.push(b);
    } while (v > 0n);
    return out;
  }

  function zigzag32(n) {
    return ((n << 1) ^ (n >> 31)) >>> 0;
  }

  function unzigzag32(n) {
    return (n >>> 1) ^ -(n & 1);
  }

  function fVarint(fieldNum, val) {
    return [...encodeVarint((fieldNum << 3) | 0), ...encodeVarint(val)];
  }

  function fBytes(fieldNum, data) {
    let arr;
    if (typeof data === 'string') arr = Array.from(textEnc.encode(data));
    else if (data instanceof Uint8Array) arr = Array.from(data);
    else arr = data;
    return [...encodeVarint((fieldNum << 3) | 2), ...encodeVarint(arr.length), ...arr];
  }

  function readVarint(u8, pos) {
    let val = 0n, shift = 0n;
    while (pos < u8.length) {
      const b = BigInt(u8[pos++]);
      val |= (b & 0x7fn) << shift;
      if (!(b & 0x80n)) break;
      shift += 7n;
    }
    return [val, pos];
  }

  function decodeFields(u8) {
    if (!(u8 instanceof Uint8Array) || !u8.byteLength) return [];
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let i = 0;
    const fields = [];
    while (i < u8.length) {
      const [tag, ni] = readVarint(u8, i);
      i = ni;
      const num = Number(tag >> 3n);
      const wt = Number(tag & 7n);
      if (wt === 0) {
        const [v, ni2] = readVarint(u8, i);
        i = ni2;
        fields.push({ num, wt, val: Number(v) });
      } else if (wt === 1) {
        fields.push({ num, wt, val: dv.getFloat64(i, true) });
        i += 8;
      } else if (wt === 2) {
        const [len, ni2] = readVarint(u8, i);
        i = ni2;
        const n = Number(len);
        fields.push({ num, wt, val: u8.subarray(i, i + n) });
        i += n;
      } else if (wt === 5) {
        fields.push({ num, wt, val: dv.getFloat32(i, true) });
        i += 4;
      } else {
        break;
      }
    }
    return fields;
  }

  function sqToEnum(sq) {
    if (!sq || sq.length < 2) return 0;
    return (Number(sq[1]) - 1) * 8 + (sq.charCodeAt(0) - 97) + 1;
  }

  function enumToSq(n) {
    if (!n || n < 1 || n > 64) return '';
    return 'abcdefgh'[(n - 1) % 8] + (Math.floor((n - 1) / 8) + 1);
  }

  function encodeMove(uci) {
    const out = [...fVarint(1, sqToEnum(uci.slice(0, 2))), ...fVarint(2, sqToEnum(uci.slice(2, 4)))];
    if (uci[4] && PROMO_TO_ENUM[uci[4]]) out.push(...fVarint(3, PROMO_TO_ENUM[uci[4]]));
    return out;
  }

  function decodeMove(u8) {
    const f = decodeFields(u8);
    const fr = enumToSq(f.find(x => x.num === 1)?.val);
    const to = enumToSq(f.find(x => x.num === 2)?.val);
    const pr = ENUM_TO_PROMO[f.find(x => x.num === 3)?.val] || '';
    return fr && to ? (fr + to + pr) : '';
  }

  function decodeEngineScore(u8) {
    const f = decodeFields(u8);
    const scField = f.find(x => x.num === 1);
    const depth = f.find(x => x.num === 2)?.val || 0;
    let scoreCp = 0, mate = null;
    if (scField) {
      const sf = decodeFields(scField.val);
      const cpF = sf.find(x => x.num === 1);
      const mwF = sf.find(x => x.num === 2);
      const mbF = sf.find(x => x.num === 3);
      if (mwF) { mate = mwF.val; scoreCp = 30000 - Math.abs(mate); }
      else if (mbF) { mate = -mbF.val; scoreCp = -30000 + Math.abs(mate); }
      else if (cpF) { scoreCp = unzigzag32(cpF.val >>> 0); }
    }
    return { scoreCp, mate, depth };
  }

  function decodeSpeech(u8) {
    const sentences = [];
    for (const s of decodeFields(u8).filter(x => x.num === 1)) {
      const frags = decodeFields(s.val)
        .filter(x => x.num === 1)
        .map(fr => {
          const t = decodeFields(fr.val).find(z => z.num === 1);
          return t ? textDec.decode(t.val) : '';
        });
      const txt = frags.join('').trim();
      if (txt) sentences.push(txt);
    }
    return sentences.join(' ');
  }

  function decodeBoardMarkings(u8) {
    const arrows = [];
    const squares = [];
    for (const f of decodeFields(u8)) {
      if (f.num === 1) {
        // ArrowMarking: arrow(1) { from(1), to(2) }, color(2)
        const af = decodeFields(f.val);
        const arrowMsg = af.find(x => x.num === 1);
        const col = MARK_COLOR_MAP[af.find(x => x.num === 2)?.val] || MARK_COLOR_MAP[4];
        if (arrowMsg) {
          const pts = decodeFields(arrowMsg.val);
          const from = enumToSq(pts.find(x => x.num === 1)?.val);
          const to = enumToSq(pts.find(x => x.num === 2)?.val);
          if (from && to) arrows.push({ from, to, color: col });
        }
      } else if (f.num === 2) {
        const sf = decodeFields(f.val);
        const sq = enumToSq(sf.find(x => x.num === 1)?.val);
        const col = MARK_COLOR_MAP[sf.find(x => x.num === 2)?.val] || MARK_COLOR_MAP[4];
        if (sq) squares.push({ sq, color: col });
      }
    }
    return { arrows, squares };
  }

  function decodeReviewMove(u8) {
    const f = decodeFields(u8);
    const mvField = f.find(x => x.num === 1);
    const clsEnum = f.find(x => x.num === 3)?.val || 0;
    const scoreField = f.find(x => x.num === 4);
    const speechField = f.find(x => x.num === 5);
    const showMoves = f.filter(x => x.num === 6).map(sm => {
      const smf = decodeFields(sm.val);
      return {
        moves: smf.filter(x => x.num === 1).map(m => decodeMove(m.val)).filter(Boolean),
        showText: smf.find(x => x.num === 2) ? textDec.decode(smf.find(x => x.num === 2).val) : 'Show Follow-Up',
      };
    }).filter(x => x.moves.length > 0);
    const markField = f.find(x => x.num === 7);

    return {
      uci: (mvField && mvField.wt === 2) ? decodeMove(mvField.val) : '',
      clsKey: CLS_ENUM_TO_KEY[clsEnum] || 'good',
      score: (scoreField && scoreField.wt === 2) ? decodeEngineScore(scoreField.val) : null,
      speech: (speechField && speechField.wt === 2) ? decodeSpeech(speechField.val) : '',
      showMoves,
      markings: (markField && markField.wt === 2) ? decodeBoardMarkings(markField.val) : { arrows: [], squares: [] },
    };
  }

  function encodeEvaluation(line, strengthEnum = 1) {
    // Use ENGINE_SF16_1_NNUE (10) with skip_eval_normalization=false for calibrated CAPS2 curve
    let chessScore;
    if (line.mate !== null && line.mate !== undefined && line.mate !== 0) {
      chessScore = line.mate > 0 ? fVarint(2, Math.abs(line.mate)) : fVarint(3, Math.abs(line.mate));
    } else {
      const clampedCp = Math.max(-29000, Math.min(29000, Math.round(line.scoreCp || 0)));
      chessScore = fVarint(1, zigzag32(clampedCp));
    }
    const engScore = [
      ...fBytes(1, chessScore),
      ...fVarint(2, Math.max(1, line.depth || 14)),
      ...fVarint(3, 10), // ENGINE_SF16_1_NNUE calibrated curve
      ...fVarint(4, line.multipv || 1),
      ...fVarint(5, strengthEnum),
      ...(line.nodes ? fVarint(6, line.nodes) : []),
    ];
    const ev = [...fBytes(1, engScore)];
    for (const u of (line.pv || []).slice(0, 12)) {
      if (u && u.length >= 4) ev.push(...fBytes(2, encodeMove(u)));
    }
    return ev;
  }

  // ==================== PERSISTENT CEE WEB WORKER ====================
  let worker = null;
  let queue = [];
  let readyPromise = null;
  let lastRootGp = null;

  function pumpQueue() {
    if (!worker || !queue.length) return;
    const top = queue[0];
    if (!top.sent) {
      top.sent = true;
      worker.postMessage({ call: top.call, args: top.args });
    }
  }

  function ensureWorker() {
    if (readyPromise) return readyPromise;
    readyPromise = new Promise((resolve, reject) => {
      try {
        worker = new Worker(WORKER_URL);
        worker.onmessage = (e) => {
          const msg = e.data;
          if (typeof msg === 'string') return; // Engine stdout/info logs
          if (!queue.length) return;
          const top = queue[0];
          if (msg && msg.error) {
            queue.shift();
            const errStr = String(msg.error);
            if (/Aborted|RuntimeError|must be restarted/i.test(errStr)) {
              try { worker.terminate?.(); } catch {}
              worker = null;
              readyPromise = null;
              lastRootGp = null;
            }
            top.reject(new Error(errStr));
            pumpQueue();
          } else if (msg && Object.prototype.hasOwnProperty.call(msg, 'proto')) {
            if (msg.is_final) {
              queue.shift();
              top.resolve(msg.proto instanceof Uint8Array ? msg.proto : new Uint8Array(msg.proto));
              pumpQueue();
            }
          } else if (msg && Object.prototype.hasOwnProperty.call(msg, 'retval')) {
            queue.shift();
            top.resolve(msg.retval);
            pumpQueue();
          }
        };
        worker.onerror = (err) => {
          err.preventDefault?.();
          const f = new Error('CEE Worker fault: ' + (err.message || 'unknown'));
          while (queue.length) queue.shift().reject(f);
          worker = null;
          readyPromise = null;
          reject(f);
        };
        // Issue CEE_DisableLog as readiness handshake + enable Chess.com Tricky (!?) experimental classification!
        callApi('CEE_DisableLog', [])
          .then(() => runFeature(-1, 46, fBytes(1, fVarint(8, 1))).catch(() => {}))
          .then(() => resolve(worker), reject);
      } catch (err) {
        readyPromise = null;
        reject(err);
      }
    });
    return readyPromise;
  }

  function callApi(call, args) {
    return new Promise((resolve, reject) => {
      queue.push({ call, args, resolve, reject, sent: false });
      if (queue.length === 1) pumpQueue();
    });
  }

  async function runFeature(gamePoint, featureId, reqBytes) {
    const handle = await callApi('CEE_NewFeature', [gamePoint, featureId, new Uint8Array(reqBytes)]);
    const proto = await callApi('CEE_Run', [handle]);
    await callApi('CEE_DisposeFeature', [handle]);
    return proto;
  }

  // Build clean standard PGN for CEE CreateNewGame
  function buildPgn({ headers = {}, sanMoves = [], startFen = '' }) {
    const h = {
      Event: headers.Event || 'Live Chess',
      White: headers.White || 'White',
      Black: headers.Black || 'Black',
      WhiteElo: headers.WhiteElo && /^\d+$/.test(String(headers.WhiteElo)) ? String(headers.WhiteElo) : '1500',
      BlackElo: headers.BlackElo && /^\d+$/.test(String(headers.BlackElo)) ? String(headers.BlackElo) : '1500',
      Result: headers.Result || '*',
    };
    if (startFen && startFen !== window.ChessCore.START_FEN) {
      h.SetUp = '1';
      h.FEN = startFen;
    }
    const headerStr = Object.entries(h).map(([k, v]) => `[${k} "${String(v).replace(/"/g, '')}"]`).join('\n');
    const tokens = [];
    for (let i = 0; i < sanMoves.length; i += 2) {
      const w = sanMoves[i]?.san;
      const b = sanMoves[i + 1]?.san;
      if (w) tokens.push(`${Math.floor(i / 2) + 1}. ${w}${b ? ' ' + b : ''}`);
    }
    return `${headerStr}\n\n${tokens.join(' ')} ${h.Result}`;
  }

  // Main Entry Point: takes Stockfish 19 Multi-PV evaluations and runs REAL Chess.com CEE GetGameReview!
  async function computeGameReview({ headers, startFen, sanMoves, sfEvals, userColor = 'w', strengthId = 'fast' }) {
    await ensureWorker();

    // Free previous game memory inside WASM heap
    if (lastRootGp !== null) {
      try { await callApi('CEE_DisposeGame', [lastRootGp]); } catch {}
      lastRootGp = null;
    }

    const strengthEnum = { fast: 1, standard: 2, deep: 3, maximum: 4 }[strengthId] || 1;
    const pgn = buildPgn({ headers, sanMoves, startFen });
    const pgnGame = [...fBytes(1, pgn), ...fVarint(2, 1)];
    const settings = [
      ...fVarint(3, userColor === 'b' ? 2 : 1), // user_color
      ...fVarint(4, 2),                         // LOCALE_EN_US
      ...fVarint(7, 2),                         // MOVE_CLASSIFICATION_VERSION_V3
      ...fVarint(10, 1),                        // force_disable_internal_engine_searches = true
      ...fBytes(11, 'classification_tricky'),   // enable Tricky (!?) classification
      ...fBytes(11, 'cee_tricky_classification'),
      ...fVarint(14, 1),                        // enable_skills = true
    ];
    const newGameReq = fBytes(1, [...fBytes(3, settings), ...fBytes(6, pgnGame)]);
    const ngProto = await runFeature(-1, 26, newGameReq);
    const playedPts = decodeFields(ngProto)
      .filter(f => f.num === 1)
      .map(f => decodeFields(f.val).find(x => x.num === 1)?.val)
      .filter(v => v !== undefined);

    if (!playedPts.length) throw new Error('CEE CreateNewGame returned 0 game points');
    lastRootGp = playedPts[0];

    // Feed ALL Stockfish 19 non-terminal evaluations into CEE via AddEvaluations (feature_id = 1)
    for (let i = 0; i < Math.min(playedPts.length, sfEvals.length); i++) {
      const evObj = sfEvals[i];
      const rawLines = evObj?.lines?.length ? evObj.lines : [];
      const lines = rawLines.filter(ln => ln && ln.pv && ln.pv.length > 0 && ln.mate !== 0);
      if (!lines.length) continue;
      const req = [];
      for (const ln of lines) req.push(...fBytes(1, encodeEvaluation(ln, strengthEnum)));
      await runFeature(playedPts[i], 1, req);
    }

    // Run Chess.com's ACTUAL GetGameReview (feature_id = 42)!
    const grRespProto = await runFeature(playedPts[0], 42, []);
    const grRespFields = decodeFields(grRespProto);
    const grField = grRespFields.find(f => f.num === 1);
    if (!grField) throw new Error('CEE GetGameReview returned empty response');

    const gr = decodeFields(grField.val);

    // 1. Highlights (Accuracy, Summary, Tallies, Report Card)
    const hlField = gr.find(f => f.num === 2);
    const hl = hlField ? decodeFields(hlField.val) : [];
    const gameSummary = hl.find(f => f.num === 1) ? textDec.decode(hl.find(f => f.num === 1).val) : '';

    let wAcc = 0, bAcc = 0;
    const accField = hl.find(f => f.num === 3);
    if (accField) {
      for (const a of decodeFields(accField.val)) {
        if (a.num === 1) wAcc = Number(a.val.toFixed(1));
        if (a.num === 2) bAcc = Number(a.val.toFixed(1));
      }
    }

    const counts = {
      w: { brilliant:0, great:0, tricky:0, best:0, excellent:0, good:0, book:0, inaccuracy:0, mistake:0, miss:0, blunder:0, forced:0 },
      b: { brilliant:0, great:0, tricky:0, best:0, excellent:0, good:0, book:0, inaccuracy:0, mistake:0, miss:0, blunder:0, forced:0 },
    };
    const talField = hl.find(f => f.num === 4);
    if (talField) {
      for (const entry of decodeFields(talField.val)) {
        const side = entry.num === 1 ? 'w' : (entry.num === 2 ? 'b' : null);
        if (!side) continue;
        const tf = decodeFields(entry.val);
        const clsKey = CLS_ENUM_TO_KEY[tf.find(z => z.num === 1)?.val];
        const cnt = tf.find(z => z.num === 2)?.val || 0;
        if (clsKey && counts[side][clsKey] !== undefined) counts[side][clsKey] += cnt;
      }
    }

    // Report Card (Effective Rating + Phase grades gp0/gp1/gp2)
    let wElo = 1200, bElo = 1200;
    const phases = { w: { gp0: null, gp1: null, gp2: null }, b: { gp0: null, gp1: null, gp2: null } };
    const rcField = hl.find(f => f.num === 5);
    if (rcField) {
      const rc = decodeFields(rcField.val);
      for (const [sideNum, sideKey] of [[1, 'w'], [2, 'b']]) {
        const sf = rc.find(x => x.num === sideNum);
        if (!sf) continue;
        const pCard = decodeFields(sf.val);
        const eff = pCard.find(x => x.num === 5)?.val || pCard.find(x => x.num === 4)?.val;
        if (eff) {
          if (sideKey === 'w') wElo = eff;
          else bElo = eff;
        }
        for (const ph of pCard.filter(x => x.num === 1)) {
          const pf = decodeFields(ph.val);
          const glyphKey = CLS_ENUM_TO_KEY[pf.find(z => z.num === 1)?.val] || 'good';
          const phaseNum = pf.find(z => z.num === 2)?.val; // 1=Opening, 2=Middlegame, 3=Endgame
          const accVal = pf.find(z => z.num === 3)?.val;
          const phKey = phaseNum === 1 ? 'gp0' : (phaseNum === 2 ? 'gp1' : (phaseNum === 3 ? 'gp2' : null));
          if (phKey && accVal !== undefined) {
            phases[sideKey][phKey] = { acc: Number(accVal.toFixed(1)), clsKey: glyphKey };
          }
        }
      }
    }

    // 2. Eval Graph ticks
    const evalTicks = [];
    const egField = gr.find(f => f.num === 1);
    if (egField) {
      for (const tk of decodeFields(egField.val).filter(x => x.num === 1)) {
        const tf = decodeFields(tk.val);
        const scF = tf.find(x => x.num === 1);
        const clsEnum = tf.find(x => x.num === 2)?.val || 0;
        const isKey = Boolean(tf.find(x => x.num === 3)?.val);
        evalTicks.push({
          score: scF ? decodeEngineScore(scF.val) : { scoreCp: 0, mate: null },
          clsKey: CLS_ENUM_TO_KEY[clsEnum] || null,
          isKeyMoment: isKey,
        });
      }
    }

    // 3. Per-move Review (PlayedMove list)
    const revField = gr.find(f => f.num === 3);
    const playedMoves = [];
    if (revField) {
      const pms = decodeFields(revField.val).filter(x => x.num === 3);
      for (const pm of pms) {
        const pf = decodeFields(pm.val);
        const isKeyMoment = Boolean(pf.find(x => x.num === 1)?.val);
        const playedF = pf.find(x => x.num === 2);
        const bestAltF = pf.find(x => x.num === 3);
        const movedColor = pf.find(x => x.num === 4)?.val === 2 ? 'b' : 'w';
        const bestNextF = pf.find(x => x.num === 8);
        playedMoves.push({
          isKeyMoment,
          movedColor,
          played: playedF ? decodeReviewMove(playedF.val) : null,
          bestAlt: bestAltF ? decodeReviewMove(bestAltF.val) : null,
          bestNext: bestNextF ? decodeReviewMove(bestNextF.val) : null,
        });
      }
    }

    // 4. Opening
    let ceeOpening = null;
    const opField = gr.find(f => f.num === 6);
    if (opField) {
      const of = decodeFields(opField.val);
      const name = of.find(x => x.num === 1) ? textDec.decode(of.find(x => x.num === 1).val) : '';
      const eco = of.find(x => x.num === 3) ? textDec.decode(of.find(x => x.num === 3).val) : '';
      if (name || eco) ceeOpening = { n: name, c: eco };
    }

    return {
      source: 'CEE_WASM_1.131.52',
      gameSummary,
      wAcc,
      bAcc,
      wElo,
      bElo,
      counts,
      phases,
      evalTicks,
      playedMoves,
      ceeOpening,
    };
  }

  return {
    ensureWorker,
    computeGameReview,
    CLS_ENUM_TO_KEY,
  };
})();
