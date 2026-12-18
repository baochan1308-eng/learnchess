'use strict';

// On Vercel Serverless, direct browser Stockfish 19 Full (95MB Multi-Threaded) + CEE WASM handles Game Review
// with zero 10s serverless timeout. Return 501 immediately so client enters warm browser review cleanly.
module.exports = (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(501).end(JSON.stringify({ fallback: 'browser', reason: 'vercel-serverless' }));
};
