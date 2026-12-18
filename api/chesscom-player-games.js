'use strict';

const https = require('https');
const zlib = require('zlib');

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

function slimGame(g) {
  return {
    url: g.url || '',
    time_class: g.time_class || 'live',
    time_control: g.time_control || '',
    end_time: g.end_time || 0,
    tcn: g.tcn || '',
    pgn: g.pgn || '',
    white: {
      username: g.white?.username || 'White',
      rating: g.white?.rating || 0,
      result: g.white?.result || '',
    },
    black: {
      username: g.black?.username || 'Black',
      rating: g.black?.rating || 0,
      result: g.black?.result || '',
    },
  };
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const user = String(req.query?.username || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!user) return res.status(400).end(JSON.stringify({ error: 'Thiếu username' }));

  try {
    const now = new Date();
    const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const curMonthUrl = `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/${ym}`;
    const archivesUrl = `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`;

    // Speculatively fetch current month in parallel with archives list (saves a full RTT!)
    const curMonthPromise = fetchHttpsJson(curMonthUrl).catch(() => null);
    const arch = await fetchHttpsJson(archivesUrl);
    const list = arch.archives || [];
    if (!list.length) {
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=180');
      return res.status(200).end(JSON.stringify({ username: user, games: [] }));
    }

    const latestUrl = list[list.length - 1];
    const latestMatchesCur = latestUrl.endsWith(`/${ym}`);
    const gamesData = latestMatchesCur
      ? ((await curMonthPromise) || (await fetchHttpsJson(latestUrl)))
      : await fetchHttpsJson(latestUrl);

    let games = gamesData.games || [];
    if (games.length < 10 && list.length >= 2) {
      try {
        const prev = await fetchHttpsJson(list[list.length - 2]);
        games = [...(prev.games || []), ...games];
      } catch {}
    }

    res.setHeader('Cache-Control', 'public, s-maxage=90, stale-while-revalidate=300');
    res.status(200).end(JSON.stringify({
      username: user,
      archive: latestUrl,
      games: games.slice(-20).reverse().map(slimGame),
    }));
  } catch (err) {
    res.status(502).end(JSON.stringify({ error: `Không tải được ván đấu của "${user}": ${err.message}` }));
  }
};
