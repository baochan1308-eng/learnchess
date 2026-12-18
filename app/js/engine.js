// Self-contained Chess AI Engine (Negamax + Alpha-Beta + Quiescence + PeSTO PST + Opening Book + Move Classifier)
window.ChessEngine = (() => {
  const { pieceColor, pieceType } = window.ChessCore;

  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

  const PST = {
    p: [
       0,  0,  0,  0,  0,  0,  0,  0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
       5,  5, 10, 27, 27, 10,  5,  5,
       0,  0,  0, 24, 24,  0,  0,  0,
       5, -5,-10,  0,  0,-10, -5,  5,
       5, 10, 10,-22,-22, 10, 10,  5,
       0,  0,  0,  0,  0,  0,  0,  0
    ],
    n: [
     -50,-40,-30,-30,-30,-30,-40,-50,
     -40,-20,  0,  0,  0,  0,-20,-40,
     -30,  0, 10, 15, 15, 10,  0,-30,
     -30,  5, 15, 20, 20, 15,  5,-30,
     -30,  0, 15, 20, 20, 15,  0,-30,
     -30,  5, 10, 15, 15, 10,  5,-30,
     -40,-20,  0,  5,  5,  0,-20,-40,
     -50,-40,-30,-30,-30,-30,-40,-50
    ],
    b: [
     -20,-10,-10,-10,-10,-10,-10,-20,
     -10,  0,  0,  0,  0,  0,  0,-10,
     -10,  0,  8, 12, 12,  8,  0,-10,
     -10,  5,  8, 12, 12,  8,  5,-10,
     -10,  0, 12, 12, 12, 12,  0,-10,
     -10, 10, 10, 10, 10, 10, 10,-10,
     -10,  5,  0,  0,  0,  0,  5,-10,
     -20,-10,-10,-10,-10,-10,-10,-20
    ],
    r: [
       0,  0,  0,  0,  0,  0,  0,  0,
       5, 10, 10, 10, 10, 10, 10,  5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
       0,  0,  0,  6,  6,  0,  0,  0
    ],
    q: [
     -20,-10,-10, -5, -5,-10,-10,-20,
     -10,  0,  0,  0,  0,  0,  0,-10,
     -10,  0,  5,  5,  5,  5,  0,-10,
      -5,  0,  5,  5,  5,  5,  0, -5,
       0,  0,  5,  5,  5,  5,  0, -5,
     -10,  5,  5,  5,  5,  5,  0,-10,
     -10,  0,  5,  0,  0,  0,  0,-10,
     -20,-10,-10, -5, -5,-10,-10,-20
    ],
    k: [
     -30,-40,-40,-50,-50,-40,-40,-30,
     -30,-40,-40,-50,-50,-40,-40,-30,
     -30,-40,-40,-50,-50,-40,-40,-30,
     -30,-40,-40,-50,-50,-40,-40,-30,
     -20,-30,-30,-40,-40,-30,-30,-20,
     -10,-20,-20,-20,-20,-20,-20,-10,
      20, 20,  0,  0,  0,  0, 20, 20,
      20, 30, 10,  0,  0, 10, 30, 20
    ]
  };

  // Compact opening book (position prefix -> candidate UCI moves)
  const BOOK = {
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b': ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
    'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b': ['d7d5', 'g8f6', 'e7e6'],
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w': ['g1f3', 'f1c4', 'b1c3'],
    'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w': ['g1f3', 'b1c3', 'c2c3'],
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b': ['b8c6', 'g8f6'],
    'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w': ['f1b5', 'f1c4', 'd2d4'],
    'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b': ['f8c5', 'g8f6'],
    'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b': ['a7a6', 'g8f6'],
    'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w': ['c2c4', 'g1f3', 'c1f4'],
  };

  const BOTS = [
    { id: 'martin', name: 'Martin', rating: 250, avatar: '👨🏻', depth: 1, blunderRate: 0.55, desc: 'Thân thiện, mới tập chơi — rất thích tặng quân miễn phí.', style: 'Người mới' },
    { id: 'elani', name: 'Elani', rating: 400, avatar: '👩🏽', depth: 1, blunderRate: 0.35, desc: 'Hay đẩy tốt sớm và đôi khi bỏ quên quân không bảo vệ.', style: 'Người mới' },
    { id: 'aron', name: 'Aron', rating: 700, avatar: '🧔🏼', depth: 2, blunderRate: 0.25, desc: 'Bắt đầu biết phát triển quân và nhập thành cơ bản.', style: 'Sơ cấp' },
    { id: 'emir', name: 'Emir', rating: 1000, avatar: '🧑🏽‍🎓', depth: 2, blunderRate: 0.14, desc: 'Tấn công trực diện, hay tìm đòn chĩa đôi và chiếu sớm.', style: 'Trung cấp' },
    { id: 'nelson', name: 'Nelson', rating: 1300, avatar: '🕶️', depth: 2, blunderRate: 0.08, desc: 'Khét tiếng hay đưa Hậu ra sớm để săn điểm yếu f7/f2.', style: 'Tấn công' },
    { id: 'antonio', name: 'Antonio', rating: 1500, avatar: '👨🏻‍🍳', depth: 3, blunderRate: 0.04, desc: 'Chơi chắc chắn, khai cuộc chuẩn và tận dụng sai lầm tốt.', style: 'Câu lạc bộ' },
    { id: 'wally', name: 'Wally', rating: 1800, avatar: '👴🏼', depth: 3, blunderRate: 0.01, desc: 'Chiến thuật sắc bén, phòng thủ chặt và tính sâu 3+ nước.', style: 'Nâng cao' },
    { id: 'torch', name: 'Torch Lite (AI)', rating: 2150, avatar: '🔥', depth: 3, blunderRate: 0, desc: 'Engine mạnh nhất offline — alpha-beta + quiescence tối đa.', style: 'Kiện tướng' },
  ];

  // Static evaluation from White's perspective (centipawns)
  function evaluateWhite(chess) {
    let score = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = chess.board[r][c];
        if (!p) continue;
        const pt = pieceType(p);
        const col = pieceColor(p);
        const idx = col === 'w' ? r * 8 + c : (7 - r) * 8 + c;
        const v = VAL[pt] + (PST[pt] ? PST[pt][idx] : 0);
        score += col === 'w' ? v : -v;
      }
    }
    return score;
  }

  function scoreMove(m) {
    let s = 0;
    if (m.captured) s += 10 * VAL[pieceType(m.captured)] - VAL[pieceType(m.piece)];
    if (m.promotion) s += VAL[m.promotion];
    if (m.castle) s += 40;
    return s;
  }

  function quiescence(chess, alpha, beta, qDepth = 3) {
    const standPat = (chess.turn === 'w' ? 1 : -1) * evaluateWhite(chess);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    if (qDepth <= 0) return alpha;

    const moves = chess.legalMoves().filter(m => m.captured || m.promotion);
    moves.sort((a, b) => scoreMove(b) - scoreMove(a));
    for (const m of moves) {
      const u = chess._applyFast(m);
      const sc = -quiescence(chess, -beta, -alpha, qDepth - 1);
      chess._undoFast(u);
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function negamax(chess, depth, alpha, beta, ply = 0) {
    const moves = chess.legalMoves();
    if (moves.length === 0) {
      if (chess.inCheck()) return -29000 + ply;
      return 0;
    }
    if (depth === 0) return quiescence(chess, alpha, beta, 2);

    moves.sort((a, b) => scoreMove(b) - scoreMove(a));
    let best = -Infinity;
    for (const m of moves) {
      const u = chess._applyFast(m);
      const val = -negamax(chess, depth - 1, -beta, -alpha, ply + 1);
      chess._undoFast(u);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  }

  // Returns { bestMove, scoreCp (White POV), mateIn, lines: [{ move, scoreCp, pv }] }
  function analyze(chess, depth = 2, multiPv = 3) {
    const work = chess.clone();
    const moves = work.legalMoves();
    if (moves.length === 0) {
      const mate = work.inCheck() ? (work.turn === 'w' ? -29000 : 29000) : 0;
      return { bestMove: null, scoreCp: mate, lines: [] };
    }

    moves.sort((a, b) => scoreMove(b) - scoreMove(a));
    const sign = work.turn === 'w' ? 1 : -1;
    const scored = [];

    for (const m of moves) {
      const u = work._applyFast(m);
      const val = -negamax(work, Math.max(0, depth - 1), -30000, 30000, 1);
      work._undoFast(u);
      scored.push({ move: m, scoreSide: val, scoreCp: val * sign });
    }

    scored.sort((a, b) => b.scoreSide - a.scoreSide);
    const top = scored.slice(0, multiPv).map(item => {
      // Compute readable SAN via temp clone
      const c2 = chess.clone();
      const mv = c2.move({ from: item.move.from, to: item.move.to, promotion: item.move.promotion });
      return {
        move: mv || item.move,
        scoreCp: item.scoreCp,
        mate: Math.abs(item.scoreCp) > 28000 ? Math.ceil((29000 - Math.abs(item.scoreCp)) / 2) * Math.sign(item.scoreCp) : null,
      };
    });

    return {
      bestMove: top[0]?.move || null,
      scoreCp: top[0]?.scoreCp ?? 0,
      mate: top[0]?.mate ?? null,
      lines: top,
    };
  }

  function pickBotMove(chess, bot = BOTS[3]) {
    const fenPrefix = chess.fen().split(' ').slice(0, 2).join(' ');
    const moves = chess.legalMoves();
    if (!moves.length) return null;

    if (bot.rating >= 900 && BOOK[fenPrefix]) {
      const candidates = BOOK[fenPrefix].filter(uci => moves.some(m => m.uci === uci));
      if (candidates.length) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        return moves.find(m => m.uci === pick);
      }
    }

    const res = analyze(chess, bot.depth, Math.min(moves.length, 6));
    if (!res.lines.length) return moves[0];

    // Calibrate blunder/inaccuracy probability by bot strength
    if (Math.random() < bot.blunderRate) {
      const pool = moves.length > 5 ? moves.slice(0, Math.min(moves.length, 10)) : moves;
      return pool[Math.floor(Math.random() * pool.length)];
    }
    if (bot.rating < 1400 && res.lines.length > 1 && Math.random() < 0.3) {
      return res.lines[1].move;
    }
    return res.bestMove;
  }

  // Convert centipawns (White POV) to Win Probability 0..100 (Chess.com / Lichess sigmoid curve)
  function cpToWinPct(cp) {
    if (Math.abs(cp) > 28000) return cp > 0 ? 100 : 0;
    const clamped = Math.max(-1500, Math.min(1500, cp));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
  }

  function classifyDrop(wpLoss, isBest, ply) {
    if (ply <= 6 && wpLoss < 3) return { key: 'book', label: 'Sách khai cuộc', glyph: '📖', color: '#a88865' };
    if (isBest) return { key: 'best', label: 'Nước tốt nhất', glyph: '★', color: '#81b64c' };
    if (wpLoss <= 2) return { key: 'excellent', label: 'Xuất sắc', glyph: '👍', color: '#96bc4b' };
    if (wpLoss <= 5) return { key: 'good', label: 'Tốt', glyph: '✓', color: '#96af8b' };
    if (wpLoss <= 10) return { key: 'inaccuracy', label: 'Chưa chuẩn', glyph: '?!', color: '#f7c631' };
    if (wpLoss <= 20) return { key: 'mistake', label: 'Sai lầm', glyph: '?', color: '#e58f2a' };
    return { key: 'blunder', label: 'Nước đi thảm họa', glyph: '??', color: '#ca3431' };
  }

  // Compute CAPS-like Accuracy (0..100) from array of win-probability losses
  function computeAccuracy(wpLosses) {
    if (!wpLosses.length) return 100;
    const avgMoveAcc = wpLosses.reduce((acc, d) => {
      const mAcc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, d)) - 3.1669));
      return acc + mAcc;
    }, 0) / wpLosses.length;
    return Number(avgMoveAcc.toFixed(1));
  }

  function formatEval(cp, mate = null) {
    if (mate) return (mate > 0 ? '+M' : '-M') + Math.abs(mate);
    if (Math.abs(cp) > 28000) return cp > 0 ? '+M' : '-M';
    const v = cp / 100;
    return (v >= 0 ? '+' : '') + v.toFixed(1);
  }

  return { BOTS, evaluateWhite, analyze, pickBotMove, cpToWinPct, classifyDrop, computeAccuracy, formatEval };
})();
