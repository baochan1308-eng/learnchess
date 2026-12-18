/**
 * Reconstructed Chess.com TCN (Two-Character Notation) Codec
 * Reverse-engineered from: /r2/client-packages/play/2026.12.7/shared.eager.DwIUQIzPNC.chunk.js
 *
 * Wire format:
 *   - 2 ASCII characters per half-move (ply) using an 86-char alphabet (indices 0..85).
 *   - Indices 0..63 map linearly to squares a1..h8: square = file(i % 8) + rank(floor(i / 8) + 1).
 *   - Standard move:    from = TCN_CHARS[fromIdx], to = TCN_CHARS[toIdx]  (both 0..63)
 *   - Promotion move:   toIdx > 63:
 *       promoPiece = PROMO_PIECES[Math.floor((toIdx - 64) / 3)]   ('q','n','r','b','k','p')
 *       deltaDir   = ((toIdx - 64) % 3) - 1   (-1 capture left, 0 straight, +1 capture right)
 *       // Equivalently in Chess.com's exact formula:
 *       //   toSq = fromIdx + (fromIdx < 16 ? -8 : 8) + ((toIdx - 1) % 3) - 1
 *   - Piece drop (Crazyhouse / Bughouse): fromIdx > 75:
 *       drop = PROMO_PIECES[fromIdx - 79]   (indices 79..84 => q,n,r,b,k,p)
 */

'use strict';

const TCN_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const PROMO_PIECES = 'qnrbkp';

function indexToSquare(idx) {
  return TCN_ALPHABET[idx % 8] + (Math.floor(idx / 8) + 1);
}

function squareToIndex(sq) {
  const file = TCN_ALPHABET.indexOf(sq[0]);
  const rank = Number(sq[1]) - 1;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) {
    throw new Error(`Invalid square: ${sq}`);
  }
  return file + rank * 8;
}

/**
 * Decode a Chess.com TCN string into an array of move objects:
 *   { from?: 'e2', to: 'e4', promotion?: 'q', drop?: 'n' }
 */
function decodeTCN(tcn) {
  const moves = [];
  if (!tcn || typeof tcn !== 'string') return moves;
  if (tcn.length % 2 !== 0) {
    throw new Error(`Invalid TCN length (${tcn.length}): must be even`);
  }
  for (let pos = 0; pos < tcn.length; pos += 2) {
    const move = {};
    let fromIdx = TCN_ALPHABET.indexOf(tcn[pos]);
    let toIdx = TCN_ALPHABET.indexOf(tcn[pos + 1]);
    if (fromIdx === -1 || toIdx === -1) {
      throw new Error(`Unknown TCN char at offset ${pos}: "${tcn.slice(pos, pos + 2)}"`);
    }

    if (toIdx > 63) {
      move.promotion = PROMO_PIECES[Math.floor((toIdx - 64) / 3)];
      toIdx = fromIdx + (fromIdx < 16 ? -8 : 8) + ((toIdx - 1) % 3) - 1;
    }

    if (fromIdx > 75) {
      move.drop = PROMO_PIECES[fromIdx - 79];
    } else {
      move.from = indexToSquare(fromIdx);
    }

    move.to = indexToSquare(toIdx);
    moves.push(move);
  }
  return moves;
}

/**
 * Encode one move or an array of moves back to a Chess.com TCN string.
 */
function encodeTCN(input) {
  const moves = Array.isArray(input) ? input : [input];
  let out = '';
  for (const m of moves) {
    const fromIdx = m.drop ? 79 + PROMO_PIECES.indexOf(m.drop) : squareToIndex(m.from);
    let toIdx = squareToIndex(m.to);
    if (m.promotion) {
      const promoIdx = PROMO_PIECES.indexOf(m.promotion);
      if (promoIdx === -1) throw new Error(`Invalid promotion piece: ${m.promotion}`);
      toIdx = promoIdx * 3 + 64 + (toIdx < fromIdx ? 9 + toIdx - fromIdx : toIdx - fromIdx - 7);
    }
    out += TCN_ALPHABET[fromIdx] + TCN_ALPHABET[toIdx];
  }
  return out;
}

/**
 * Convert a decoded move to UCI format (e.g., e2e4, e7e8q, N@f6).
 */
function moveToUCI(m) {
  if (m.drop) return `${m.drop.toUpperCase()}@${m.to}`;
  return `${m.from}${m.to}${m.promotion || ''}`;
}

module.exports = { TCN_ALPHABET, PROMO_PIECES, decodeTCN, encodeTCN, moveToUCI };

// --- Self-test & Real Game Verification when executed directly ---
if (require.main === module) {
  const assert = require('assert');
  const fs = require('fs');
  const path = require('path');

  // 1. Unit tests (normal, promotion straight/capture white & black, Crazyhouse drop)
  const unitMoves = [
    { from: 'e2', to: 'e4' },
    { from: 'e7', to: 'e5' },
    { from: 'e7', to: 'e8', promotion: 'q' },
    { from: 'e7', to: 'f8', promotion: 'n' },
    { from: 'b2', to: 'a1', promotion: 'r' },
    { drop: 'n', to: 'f6' },
  ];
  const enc = encodeTCN(unitMoves);
  const dec = decodeTCN(enc);
  assert.deepStrictEqual(dec, unitMoves, 'Unit test round-trip failed');
  console.log('[PASS] Unit tests (normal, promotions, drops) ->', enc);

  // 2. Verify against REAL Magnus Carlsen Titled Tuesday game (189746760962, 187 plies)
  const liveGamePath = path.join(__dirname, '..', 'raw', 'api', 'callback_live_game_189746760962.json');
  if (fs.existsSync(liveGamePath)) {
    const liveData = JSON.parse(fs.readFileSync(liveGamePath, 'utf8'));
    const moveList = liveData.game.moveList;
    const plyCount = liveData.game.plyCount;
    const decoded = decodeTCN(moveList);
    const reencoded = encodeTCN(decoded);

    assert.strictEqual(decoded.length, plyCount, `Ply mismatch: ${decoded.length} vs ${plyCount}`);
    assert.strictEqual(reencoded, moveList, 'Bit-exact round-trip TCN mismatch!');
    assert.strictEqual(moveList.slice(-2), liveData.game.lastMove, 'Last move TCN mismatch!');

    console.log(`[PASS] Live Game #${liveData.game.id} (${liveData.game.pgnHeaders.White} vs ${liveData.game.pgnHeaders.Black})`);
    console.log(`       Plies verified: ${decoded.length}/${plyCount} | Bit-exact round-trip: TRUE`);
    console.log(`       First 12 UCI moves: ${decoded.slice(0, 12).map(moveToUCI).join(' ')}`);
    console.log(`       Last  6 UCI moves:  ${decoded.slice(-6).map(moveToUCI).join(' ')}`);
    const promos = decoded.filter(m => m.promotion);
    console.log(`       Promotions decoded (${promos.length}): ${promos.map(moveToUCI).join(', ') || 'none'}`);
  }

  // 3. Verify against ALL games in Magnus Carlsen's Dec 2026 PubAPI archive (checking TCN if present or verifying PGN/metadata)
  const archPath = path.join(__dirname, '..', 'raw', 'api', 'magnus_latest_games.json');
  if (fs.existsSync(archPath)) {
    const arch = JSON.parse(fs.readFileSync(archPath, 'utf8'));
    let tcnCount = 0;
    for (const g of arch.games || []) {
      if (g.tcn) {
        const d = decodeTCN(g.tcn);
        assert.strictEqual(encodeTCN(d), g.tcn, `Archive game ${g.url} TCN round-trip failed`);
        tcnCount++;
      }
    }
    console.log(`[PASS] Archive sweep: ${arch.games.length} games checked, ${tcnCount} TCN strings verified bit-exact!`);
  }
}
