// Complete FIDE Chess Rules Engine + Reverse-Engineered Chess.com TCN Codec
window.ChessCore = (() => {
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const TCN_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
  const PROMO_PIECES = 'qnrbkp';
  const FILES = 'abcdefgh';
  const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  function sqToRC(sq) { return [8 - Number(sq[1]), sq.charCodeAt(0) - 97]; }
  function rcToSq(r, c) { return FILES[c] + (8 - r); }
  function inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
  function pieceColor(p) { return !p ? null : (p === p.toUpperCase() ? 'w' : 'b'); }
  function pieceType(p) { return !p ? null : p.toLowerCase(); }

  // Reverse-engineered verbatim from Chess.com /r2/client-packages/play/2026.12.7/shared.eager.DwIUQIzPNC.chunk.js
  function decodeTCN(tcn) {
    const out = [];
    if (!tcn || tcn.length % 2 !== 0) return out;
    for (let i = 0; i < tcn.length; i += 2) {
      let a = TCN_ALPHABET.indexOf(tcn[i]);
      let b = TCN_ALPHABET.indexOf(tcn[i + 1]);
      if (a < 0 || b < 0) continue;
      const m = {};
      if (b > 63) {
        m.promotion = PROMO_PIECES[Math.floor((b - 64) / 3)];
        b = a + (a < 16 ? -8 : 8) + ((b - 1) % 3) - 1;
      }
      if (a > 75) m.drop = PROMO_PIECES[a - 79];
      else m.from = TCN_ALPHABET[a % 8] + (Math.floor(a / 8) + 1);
      m.to = TCN_ALPHABET[b % 8] + (Math.floor(b / 8) + 1);
      out.push(m);
    }
    return out;
  }

  function encodeTCN(moves) {
    const arr = Array.isArray(moves) ? moves : [moves];
    let s = '';
    for (const m of arr) {
      const a = m.drop ? 79 + PROMO_PIECES.indexOf(m.drop) : TCN_ALPHABET.indexOf(m.from[0]) + (Number(m.from[1]) - 1) * 8;
      let b = TCN_ALPHABET.indexOf(m.to[0]) + (Number(m.to[1]) - 1) * 8;
      if (m.promotion) {
        b = PROMO_PIECES.indexOf(m.promotion) * 3 + 64 + (b < a ? 9 + b - a : b - a - 7);
      }
      s += TCN_ALPHABET[a] + TCN_ALPHABET[b];
    }
    return s;
  }

  class Chess {
    constructor(fen = START_FEN) {
      this.load(fen);
    }

    clone() {
      const c = new Chess();
      c.board = this.board.map(r => r.slice());
      c.turn = this.turn;
      c.castling = { ...this.castling };
      c.ep = this.ep ? [...this.ep] : null;
      c.halfmove = this.halfmove;
      c.fullmove = this.fullmove;
      c.history = this.history.map(h => ({ ...h }));
      c.posCounts = new Map(this.posCounts);
      return c;
    }

    load(fen = START_FEN) {
      const parts = fen.trim().split(/\s+/);
      const rows = parts[0].split('/');
      this.board = Array.from({ length: 8 }, () => Array(8).fill(''));
      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rows[r]) {
          if (ch >= '1' && ch <= '8') c += Number(ch);
          else this.board[r][c++] = ch;
        }
      }
      this.turn = parts[1] === 'b' ? 'b' : 'w';
      const cast = parts[2] || '-';
      this.castling = { K: cast.includes('K'), Q: cast.includes('Q'), k: cast.includes('k'), q: cast.includes('q') };
      this.ep = parts[3] && parts[3] !== '-' ? sqToRC(parts[3]) : null;
      this.halfmove = Number(parts[4] || 0);
      this.fullmove = Number(parts[5] || 1);
      this.history = [];
      this.posCounts = new Map();
      this._recordPos();
    }

    _posKey() {
      let s = '';
      for (let r = 0; r < 8; r++) s += this.board[r].map(x => x || '.').join('');
      const c = (this.castling.K ? 'K' : '') + (this.castling.Q ? 'Q' : '') + (this.castling.k ? 'k' : '') + (this.castling.q ? 'q' : '');
      return `${s} ${this.turn} ${c || '-'} ${this.ep ? rcToSq(this.ep[0], this.ep[1]) : '-'}`;
    }

    _recordPos() {
      const k = this._posKey();
      this.posCounts.set(k, (this.posCounts.get(k) || 0) + 1);
    }

    fen() {
      const rows = [];
      for (let r = 0; r < 8; r++) {
        let row = '', empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) empty++;
          else { if (empty) { row += empty; empty = 0; } row += p; }
        }
        if (empty) row += empty;
        rows.push(row);
      }
      const c = (this.castling.K ? 'K' : '') + (this.castling.Q ? 'Q' : '') + (this.castling.k ? 'k' : '') + (this.castling.q ? 'q' : '');
      return `${rows.join('/')} ${this.turn} ${c || '-'} ${this.ep ? rcToSq(this.ep[0], this.ep[1]) : '-'} ${this.halfmove} ${this.fullmove}`;
    }

    get(sq) {
      const [r, c] = sqToRC(sq);
      return this.board[r][c];
    }

    findKing(color) {
      const target = color === 'w' ? 'K' : 'k';
      for (let r = 0; r < 8; r++)
        for (let c = 0; c < 8; c++)
          if (this.board[r][c] === target) return [r, c];
      return null;
    }

    isSquareAttacked(tr, tc, byColor) {
      // Pawn attacks
      const pawnDir = byColor === 'w' ? 1 : -1;
      const pawnChar = byColor === 'w' ? 'P' : 'p';
      for (const dc of [-1, 1]) {
        const pr = tr + pawnDir, pc = tc + dc;
        if (inBounds(pr, pc) && this.board[pr][pc] === pawnChar) return true;
      }
      // Knight
      const kn = byColor === 'w' ? 'N' : 'n';
      for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr = tr + dr, nc = tc + dc;
        if (inBounds(nr, nc) && this.board[nr][nc] === kn) return true;
      }
      // King
      const kg = byColor === 'w' ? 'K' : 'k';
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const kr = tr + dr, kc = tc + dc;
        if (inBounds(kr, kc) && this.board[kr][kc] === kg) return true;
      }
      // Orthogonal (R/Q)
      const rk = byColor === 'w' ? 'R' : 'r';
      const qn = byColor === 'w' ? 'Q' : 'q';
      for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        let r = tr + dr, c = tc + dc;
        while (inBounds(r, c)) {
          const p = this.board[r][c];
          if (p) { if (p === rk || p === qn) return true; break; }
          r += dr; c += dc;
        }
      }
      // Diagonal (B/Q)
      const bs = byColor === 'w' ? 'B' : 'b';
      for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        let r = tr + dr, c = tc + dc;
        while (inBounds(r, c)) {
          const p = this.board[r][c];
          if (p) { if (p === bs || p === qn) return true; break; }
          r += dr; c += dc;
        }
      }
      return false;
    }

    inCheck(color = this.turn) {
      const k = this.findKing(color);
      if (!k) return false;
      return this.isSquareAttacked(k[0], k[1], color === 'w' ? 'b' : 'w');
    }

    _pseudoMoves() {
      const moves = [];
      const us = this.turn;
      const them = us === 'w' ? 'b' : 'w';

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p || pieceColor(p) !== us) continue;
          const pt = pieceType(p);

          if (pt === 'p') {
            const dir = us === 'w' ? -1 : 1;
            const startRow = us === 'w' ? 6 : 1;
            const promoRow = us === 'w' ? 0 : 7;
            const r1 = r + dir;
            if (inBounds(r1, c) && !this.board[r1][c]) {
              if (r1 === promoRow) {
                for (const pr of ['q','r','b','n']) moves.push({ fr: r, fc: c, tr: r1, tc: c, piece: p, promotion: pr });
              } else {
                moves.push({ fr: r, fc: c, tr: r1, tc: c, piece: p });
                const r2 = r + 2 * dir;
                if (r === startRow && !this.board[r2][c]) {
                  moves.push({ fr: r, fc: c, tr: r2, tc: c, piece: p, doublePush: true });
                }
              }
            }
            for (const dc of [-1, 1]) {
              const tc = c + dc;
              if (!inBounds(r1, tc)) continue;
              const cap = this.board[r1][tc];
              if (cap && pieceColor(cap) === them) {
                if (r1 === promoRow) {
                  for (const pr of ['q','r','b','n']) moves.push({ fr: r, fc: c, tr: r1, tc, piece: p, captured: cap, promotion: pr });
                } else {
                  moves.push({ fr: r, fc: c, tr: r1, tc, piece: p, captured: cap });
                }
              } else if (this.ep && this.ep[0] === r1 && this.ep[1] === tc) {
                moves.push({ fr: r, fc: c, tr: r1, tc, piece: p, captured: them === 'w' ? 'P' : 'p', enPassant: true });
              }
            }
          } else if (pt === 'n') {
            for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
              const tr = r + dr, tc = c + dc;
              if (!inBounds(tr, tc)) continue;
              const cap = this.board[tr][tc];
              if (!cap || pieceColor(cap) === them) moves.push({ fr: r, fc: c, tr, tc, piece: p, captured: cap || null });
            }
          } else if (pt === 'b' || pt === 'r' || pt === 'q') {
            const dirs = [];
            if (pt !== 'r') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
            if (pt !== 'b') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
            for (const [dr, dc] of dirs) {
              let tr = r + dr, tc = c + dc;
              while (inBounds(tr, tc)) {
                const cap = this.board[tr][tc];
                if (!cap) moves.push({ fr: r, fc: c, tr, tc, piece: p });
                else {
                  if (pieceColor(cap) === them) moves.push({ fr: r, fc: c, tr, tc, piece: p, captured: cap });
                  break;
                }
                tr += dr; tc += dc;
              }
            }
          } else if (pt === 'k') {
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
              if (!dr && !dc) continue;
              const tr = r + dr, tc = c + dc;
              if (!inBounds(tr, tc)) continue;
              const cap = this.board[tr][tc];
              if (!cap || pieceColor(cap) === them) moves.push({ fr: r, fc: c, tr, tc, piece: p, captured: cap || null });
            }
            // Castling
            const row = us === 'w' ? 7 : 0;
            if (r === row && c === 4 && !this.isSquareAttacked(row, 4, them)) {
              const canK = us === 'w' ? this.castling.K : this.castling.k;
              const canQ = us === 'w' ? this.castling.Q : this.castling.q;
              if (canK && !this.board[row][5] && !this.board[row][6] &&
                  !this.isSquareAttacked(row, 5, them) && !this.isSquareAttacked(row, 6, them)) {
                moves.push({ fr: row, fc: 4, tr: row, tc: 6, piece: p, castle: 'K' });
              }
              if (canQ && !this.board[row][3] && !this.board[row][2] && !this.board[row][1] &&
                  !this.isSquareAttacked(row, 3, them) && !this.isSquareAttacked(row, 2, them)) {
                moves.push({ fr: row, fc: 4, tr: row, tc: 2, piece: p, castle: 'Q' });
              }
            }
          }
        }
      }
      return moves;
    }

    _applyFast(m) {
      const undo = {
        m,
        castling: { ...this.castling },
        ep: this.ep,
        halfmove: this.halfmove,
        fullmove: this.fullmove,
        turn: this.turn,
        capturedPiece: this.board[m.tr][m.tc],
      };
      const us = this.turn;
      this.board[m.fr][m.fc] = '';
      if (m.enPassant) {
        this.board[m.fr][m.tc] = '';
      }
      let placed = m.piece;
      if (m.promotion) placed = us === 'w' ? m.promotion.toUpperCase() : m.promotion.toLowerCase();
      this.board[m.tr][m.tc] = placed;

      if (m.castle === 'K') {
        this.board[m.fr][5] = this.board[m.fr][7];
        this.board[m.fr][7] = '';
      } else if (m.castle === 'Q') {
        this.board[m.fr][3] = this.board[m.fr][0];
        this.board[m.fr][0] = '';
      }

      // Update castling rights
      if (m.piece === 'K') { this.castling.K = false; this.castling.Q = false; }
      if (m.piece === 'k') { this.castling.k = false; this.castling.q = false; }
      if ((m.fr === 7 && m.fc === 0) || (m.tr === 7 && m.tc === 0)) this.castling.Q = false;
      if ((m.fr === 7 && m.fc === 7) || (m.tr === 7 && m.tc === 7)) this.castling.K = false;
      if ((m.fr === 0 && m.fc === 0) || (m.tr === 0 && m.tc === 0)) this.castling.q = false;
      if ((m.fr === 0 && m.fc === 7) || (m.tr === 0 && m.tc === 7)) this.castling.k = false;

      this.ep = m.doublePush ? [(m.fr + m.tr) / 2, m.fc] : null;
      this.halfmove = (pieceType(m.piece) === 'p' || m.captured) ? 0 : this.halfmove + 1;
      if (us === 'b') this.fullmove++;
      this.turn = us === 'w' ? 'b' : 'w';
      return undo;
    }

    _undoFast(u) {
      const m = u.m;
      this.turn = u.turn;
      this.castling = u.castling;
      this.ep = u.ep;
      this.halfmove = u.halfmove;
      this.fullmove = u.fullmove;
      this.board[m.fr][m.fc] = m.piece;
      this.board[m.tr][m.tc] = u.capturedPiece;
      if (m.enPassant) {
        this.board[m.fr][m.tc] = this.turn === 'w' ? 'p' : 'P';
      }
      if (m.castle === 'K') {
        this.board[m.fr][7] = this.board[m.fr][5];
        this.board[m.fr][5] = '';
      } else if (m.castle === 'Q') {
        this.board[m.fr][0] = this.board[m.fr][3];
        this.board[m.fr][3] = '';
      }
    }

    legalMoves(fromSq = null) {
      const us = this.turn;
      const pseudo = this._pseudoMoves();
      const legal = [];
      for (const m of pseudo) {
        if (fromSq && rcToSq(m.fr, m.fc) !== fromSq) continue;
        const u = this._applyFast(m);
        const ok = !this.inCheck(us);
        this._undoFast(u);
        if (ok) {
          m.from = rcToSq(m.fr, m.fc);
          m.to = rcToSq(m.tr, m.tc);
          m.uci = m.from + m.to + (m.promotion || '');
          legal.push(m);
        }
      }
      return legal;
    }

    _toSAN(m, allLegal) {
      if (m.castle === 'K') return 'O-O';
      if (m.castle === 'Q') return 'O-O-O';
      const pt = pieceType(m.piece);
      let s = '';
      if (pt !== 'p') {
        s += pt.toUpperCase();
        const ambig = allLegal.filter(o => o !== m && o.piece === m.piece && o.tr === m.tr && o.tc === m.tc);
        if (ambig.length) {
          const sameFile = ambig.some(o => o.fc === m.fc);
          const sameRank = ambig.some(o => o.fr === m.fr);
          if (!sameFile) s += FILES[m.fc];
          else if (!sameRank) s += (8 - m.fr);
          else s += FILES[m.fc] + (8 - m.fr);
        }
      } else if (m.captured) {
        s += FILES[m.fc];
      }
      if (m.captured) s += 'x';
      s += m.to;
      if (m.promotion) s += '=' + m.promotion.toUpperCase();
      return s;
    }

    move(input) {
      const all = this.legalMoves();
      let found = null;
      if (typeof input === 'string') {
        const clean = input.trim();
        found = all.find(m => m.uci === clean || this._toSAN(m, all) === clean.replace(/[+#!?]+$/, ''));
      } else if (input && input.from && input.to) {
        found = all.find(m => m.from === input.from && m.to === input.to && (!m.promotion || m.promotion === (input.promotion || 'q')));
      }
      if (!found) return null;
      let san = this._toSAN(found, all);
      const undo = this._applyFast(found);
      const inChk = this.inCheck(this.turn);
      const oppLegal = this.legalMoves();
      if (inChk) san += oppLegal.length === 0 ? '#' : '+';
      found.san = san;
      found.check = inChk;
      found.checkmate = inChk && oppLegal.length === 0;
      found.fenAfter = this.fen();
      found.tcn = encodeTCN(found);
      this._recordPos();
      this.history.push({ move: found, undo, posKey: this._posKey() });
      return found;
    }

    undo() {
      const last = this.history.pop();
      if (!last) return null;
      const cnt = this.posCounts.get(last.posKey) || 1;
      if (cnt <= 1) this.posCounts.delete(last.posKey);
      else this.posCounts.set(last.posKey, cnt - 1);
      this._undoFast(last.undo);
      return last.move;
    }

    isInsufficientMaterial() {
      const pieces = [];
      for (let r = 0; r < 8; r++)
        for (let c = 0; c < 8; c++)
          if (this.board[r][c] && pieceType(this.board[r][c]) !== 'k') pieces.push({ p: this.board[r][c], sq: (r + c) % 2 });
      if (pieces.length === 0) return true;
      if (pieces.length === 1 && ['n', 'b'].includes(pieceType(pieces[0].p))) return true;
      if (pieces.length === 2 && pieces.every(x => pieceType(x.p) === 'b') && pieces[0].sq === pieces[1].sq) return true;
      return false;
    }

    status() {
      const moves = this.legalMoves();
      const inChk = this.inCheck();
      if (moves.length === 0) {
        if (inChk) return { over: true, winner: this.turn === 'w' ? 'b' : 'w', reason: 'Checkmate' };
        return { over: true, winner: 'draw', reason: 'Stalemate' };
      }
      if (this.halfmove >= 100) return { over: true, winner: 'draw', reason: '50-move rule' };
      if ((this.posCounts.get(this._posKey()) || 0) >= 3) return { over: true, winner: 'draw', reason: 'Threefold repetition' };
      if (this.isInsufficientMaterial()) return { over: true, winner: 'draw', reason: 'Insufficient material' };
      return { over: false, inCheck: inChk };
    }

    materialDiff() {
      const captured = { w: [], b: [] }; // pieces captured BY white (black pieces) and BY black (white pieces)
      const startCounts = { P:8, N:2, B:2, R:2, Q:1, p:8, n:2, b:2, r:2, q:1 };
      const curCounts = {};
      let wScore = 0, bScore = 0;
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (!p) continue;
        curCounts[p] = (curCounts[p] || 0) + 1;
        if (pieceColor(p) === 'w') wScore += PIECE_VALUES[pieceType(p)];
        else bScore += PIECE_VALUES[pieceType(p)];
      }
      for (const p of ['q','r','b','n','p']) {
        const lostB = Math.max(0, startCounts[p] - (curCounts[p] || 0));
        for (let i = 0; i < lostB; i++) captured.w.push(p);
        const P = p.toUpperCase();
        const lostW = Math.max(0, startCounts[P] - (curCounts[P] || 0));
        for (let i = 0; i < lostW; i++) captured.b.push(P);
      }
      return { diff: wScore - bScore, captured };
    }

    tcn() {
      return encodeTCN(this.history.map(h => h.move));
    }

    pgn(headers = {}) {
      const h = Object.entries(headers).map(([k, v]) => `[${k} "${v}"]`).join('\n');
      const moves = [];
      for (let i = 0; i < this.history.length; i += 2) {
        const w = this.history[i].move.san;
        const b = this.history[i + 1]?.move.san;
        moves.push(`${Math.floor(i / 2) + 1}. ${w}${b ? ' ' + b : ''}`);
      }
      return (h ? h + '\n\n' : '') + moves.join(' ');
    }
  }

  return { Chess, START_FEN, decodeTCN, encodeTCN, sqToRC, rcToSq, pieceColor, pieceType };
})();
