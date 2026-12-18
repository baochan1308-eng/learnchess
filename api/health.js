'use strict';

module.exports = (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(200).end(JSON.stringify({
    ok: true,
    runtime: 'vercel-serverless',
    ecoCount: 61195,
    familyCount: 103,
    mode: 'browser-sf19-full-mt',
  }));
};
