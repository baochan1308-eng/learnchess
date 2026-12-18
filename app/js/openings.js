// ECO Opening Book & Diamond Opening Explorer Database
window.ChessOpenings = (() => {
  const OPENINGS = [
    { eco: 'A00', name: "King's Fianchetto Opening (Benko)", moves: ['g3'] },
    { eco: 'A00', name: "Polish Opening", moves: ['b4'] },
    { eco: 'A01', name: "Nimzowitsch-Larsen Attack", moves: ['b3'] },
    { eco: 'A04', name: "Réti Opening", moves: ['Nf3'] },
    { eco: 'A10', name: "English Opening", moves: ['c4'] },
    { eco: 'A20', name: "English Opening: Reversed Sicilian", moves: ['c4','e5'] },
    { eco: 'A40', name: "Queen's Pawn Opening", moves: ['d4'] },
    { eco: 'A45', name: "Trompowsky Attack", moves: ['d4','Nf6','Bg5'] },
    { eco: 'A46', name: "Queen's Pawn Opening: Zukertort", moves: ['d4','Nf6','Nf3'] },
    { eco: 'D02', name: "London System", moves: ['d4','d5','Nf3','Nf6','Bf4'] },
    { eco: 'D00', name: "London System", moves: ['d4','d5','Bf4'] },
    { eco: 'D02', name: "Queen's Pawn Opening: Zukertort, Chigorin Variation", moves: ['d4','d5','Nf3','Nc6'] },
    { eco: 'D05', name: "Colle System", moves: ['d4','d5','Nf3','Nf6','e3'] },
    { eco: 'D06', name: "Queen's Gambit", moves: ['d4','d5','c4'] },
    { eco: 'D10', name: "Slav Defense", moves: ['d4','d5','c4','c6'] },
    { eco: 'D20', name: "Queen's Gambit Accepted", moves: ['d4','d5','c4','dxc4'] },
    { eco: 'D30', name: "Queen's Gambit Declined", moves: ['d4','d5','c4','e6'] },
    { eco: 'D43', name: "Semi-Slav Defense", moves: ['d4','d5','c4','c6','Nf3','Nf6','Nc3','e6'] },
    { eco: 'D70', name: "Grünfeld Defense", moves: ['d4','Nf6','c4','g6','Nc3','d5'] },
    { eco: 'E00', name: "Catalan Opening", moves: ['d4','Nf6','c4','e6','g3'] },
    { eco: 'E20', name: "Nimzo-Indian Defense", moves: ['d4','Nf6','c4','e6','Nc3','Bb4'] },
    { eco: 'E60', name: "King's Indian Defense", moves: ['d4','Nf6','c4','g6'] },
    { eco: 'E61', name: "King's Indian Defense: Classical", moves: ['d4','Nf6','c4','g6','Nc3','Bg7','e4','d6'] },
    { eco: 'B00', name: "King's Pawn Opening", moves: ['e4'] },
    { eco: 'B01', name: "Scandinavian Defense", moves: ['e4','d5'] },
    { eco: 'B02', name: "Alekhine's Defense", moves: ['e4','Nf6'] },
    { eco: 'B06', name: "Modern Defense", moves: ['e4','g6'] },
    { eco: 'B07', name: "Pirc Defense", moves: ['e4','d6','d4','Nf6','Nc3','g6'] },
    { eco: 'B10', name: "Caro-Kann Defense", moves: ['e4','c6'] },
    { eco: 'B12', name: "Caro-Kann Defense: Advance Variation", moves: ['e4','c6','d4','d5','e5'] },
    { eco: 'B13', name: "Caro-Kann Defense: Exchange Variation", moves: ['e4','c6','d4','d5','exd5','cxd5'] },
    { eco: 'B20', name: "Sicilian Defense", moves: ['e4','c5'] },
    { eco: 'B22', name: "Sicilian Defense: Alapin Variation", moves: ['e4','c5','c3'] },
    { eco: 'B23', name: "Sicilian Defense: Closed", moves: ['e4','c5','Nc3'] },
    { eco: 'B30', name: "Sicilian Defense: Rossolimo / Old Sicilian", moves: ['e4','c5','Nf3','Nc6'] },
    { eco: 'B50', name: "Sicilian Defense: Open", moves: ['e4','c5','Nf3','d6','d4','cxd4','Nxd4'] },
    { eco: 'B90', name: "Sicilian Defense: Najdorf Variation", moves: ['e4','c5','Nf3','d6','d4','cxd4','Nxd4','Nf6','Nc3','a6'] },
    { eco: 'C00', name: "French Defense", moves: ['e4','e6'] },
    { eco: 'C02', name: "French Defense: Advance Variation", moves: ['e4','e6','d4','d5','e5'] },
    { eco: 'C20', name: "King's Pawn Game", moves: ['e4','e5'] },
    { eco: 'C23', name: "Bishop's Opening", moves: ['e4','e5','Bc4'] },
    { eco: 'C25', name: "Vienna Game", moves: ['e4','e5','Nc3'] },
    { eco: 'C30', name: "King's Gambit", moves: ['e4','e5','f4'] },
    { eco: 'C41', name: "Philidor Defense", moves: ['e4','e5','Nf3','d6'] },
    { eco: 'C42', name: "Petrov's Defense", moves: ['e4','e5','Nf3','Nf6'] },
    { eco: 'C44', name: "Scotch Game", moves: ['e4','e5','Nf3','Nc6','d4'] },
    { eco: 'C46', name: "Three Knights Opening", moves: ['e4','e5','Nf3','Nc6','Nc3'] },
    { eco: 'C47', name: "Four Knights Game", moves: ['e4','e5','Nf3','Nc6','Nc3','Nf6'] },
    { eco: 'C50', name: "Italian Game", moves: ['e4','e5','Nf3','Nc6','Bc4'] },
    { eco: 'C50', name: "Italian Game: Giuoco Piano", moves: ['e4','e5','Nf3','Nc6','Bc4','Bc5'] },
    { eco: 'C55', name: "Italian Game: Two Knights Defense", moves: ['e4','e5','Nf3','Nc6','Bc4','Nf6'] },
    { eco: 'C57', name: "Italian Game: Fried Liver Attack", moves: ['e4','e5','Nf3','Nc6','Bc4','Nf6','Ng5'] },
    { eco: 'C60', name: "Ruy López (Spanish Opening)", moves: ['e4','e5','Nf3','Nc6','Bb5'] },
    { eco: 'C65', name: "Ruy López: Berlin Defense", moves: ['e4','e5','Nf3','Nc6','Bb5','Nf6'] },
    { eco: 'C70', name: "Ruy López: Morphy Defense", moves: ['e4','e5','Nf3','Nc6','Bb5','a6'] },
    { eco: 'C78', name: "Ruy López: Closed", moves: ['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6','O-O'] },
  ];

  function detect(sanMoves) {
    const clean = sanMoves.map(m => (typeof m === 'string' ? m : m.san).replace(/[+#!?]+$/, ''));
    let best = null;
    for (const op of OPENINGS) {
      if (op.moves.length > clean.length) continue;
      let ok = true;
      for (let i = 0; i < op.moves.length; i++) {
        if (clean[i] !== op.moves[i]) { ok = false; break; }
      }
      if (ok && (!best || op.moves.length >= best.moves.length)) best = op;
    }
    return best || { eco: '—', name: clean.length ? 'Thế cờ tự do / Khai cuộc hiếm' : 'Thế cờ ban đầu', moves: [] };
  }

  function isKnownPrefix(sanMoves) {
    const clean = sanMoves.map(m => (typeof m === 'string' ? m : m.san).replace(/[+#!?]+$/, ''));
    if (!clean.length) return false;
    return OPENINGS.some(op => op.moves.length >= clean.length && clean.every((s, i) => op.moves[i] === s));
  }

  function nextContinuations(sanMoves) {
    const clean = sanMoves.map(m => (typeof m === 'string' ? m : m.san).replace(/[+#!?]+$/, ''));
    const map = new Map();
    for (const op of OPENINGS) {
      if (op.moves.length <= clean.length) continue;
      if (clean.every((s, i) => op.moves[i] === s)) {
        const nextSan = op.moves[clean.length];
        if (!map.has(nextSan)) map.set(nextSan, { san: nextSan, eco: op.eco, name: op.name });
      }
    }
    return [...map.values()];
  }

  return { OPENINGS, detect, isKnownPrefix, nextContinuations };
})();
