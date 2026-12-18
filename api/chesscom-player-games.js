'use strict';

const https = require('https');

function fetchHttpsJson(targetUrl) {
  return new Promise((resolve, reject) => {
    const req = https.get(targetUrl, {
      headers: { 'User-Agent': 'ChessCom-Local-Diamond-Review/1.0', 'Accept': 'application/json' },
    }, (resp) => {
      if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location) {
        resp.resume();
        return fetchHttpsJson(resp.headers.location).then(resolve, reject);
      }
      let body = '';
      resp.on('data', chunk => { body += chunk; });
      resp.on('end', () => {
        if (resp.statusCode !== 200) return reject(new Error(`HTTP ${resp.statusCode}`));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('timeout')));
  });
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const user = String(req.query?.username || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!user) return res.status(400).end(JSON.stringify({ error: 'Thiếu username' }));

  try {
    const arch = await fetchHttpsJson(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`);
    const list = arch.archives || [];
    if (!list.length) return res.status(200).end(JSON.stringify({ username: user, games: [] }));
    const latestUrl = list[list.length - 1];
    const gamesData = await fetchHttpsJson(latestUrl);
    let games = gamesData.games || [];
    if (games.length < 10 && list.length >= 2) {
      try {
        const prev = await fetchHttpsJson(list[list.length - 2]);
        games = [...(prev.games || []), ...games];
      } catch {}
    }
    res.status(200).end(JSON.stringify({ username: user, archive: latestUrl, games: games.slice(-30).reverse() }));
  } catch (err) {
    res.status(502).end(JSON.stringify({ error: `Không tải được ván đấu của "${user}": ${err.message}` }));
  }
};
