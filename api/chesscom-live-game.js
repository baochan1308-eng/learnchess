'use strict';

const https = require('https');
const zlib = require('zlib');
const { decodeTCN, moveToUCI } = require('../reconstructed/tcn');

const keepAliveAgent = new https.Agent({ keepAlive: true, maxSockets: 16 });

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
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('timeout')));
  });
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const rawId = String(req.query?.id || '').trim();
  const m = rawId.match(/(\d{6,})/);
  const gameId = m ? m[1] : '';
  if (!gameId) return res.status(400).end(JSON.stringify({ error: 'ID ván đấu không hợp lệ' }));

  try {
    const data = await fetchHttpsJson(`https://www.chess.com/callback/live/game/${gameId}`);
    const g = data.game || {};
    const players = data.players || {};
    const moves = decodeTCN(g.moveList || '').map((mv, i) => ({ ...mv, ply: i + 1, uci: moveToUCI(mv) }));
    const timestamps = (g.moveTimestamps || '').split(',').filter(Boolean).map(Number);
    const wPlayer = players.bottom?.color === 'white' ? players.bottom : players.top;
    const bPlayer = players.bottom?.color === 'black' ? players.bottom : players.top;

    res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=300');
    res.status(200).end(JSON.stringify({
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
    }));
  } catch (err) {
    res.status(502).end(JSON.stringify({ error: `Không tải được ván #${gameId}: ${err.message}` }));
  }
};
