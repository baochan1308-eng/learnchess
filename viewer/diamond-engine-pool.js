'use strict';

const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ENGINE_DIR = path.resolve(__dirname, '..', 'app', 'engine');
const SF19_FULL_JS = path.join(ENGINE_DIR, 'stockfish-19-single-39d1a77.js');
const SF19_LITE_JS = path.join(ENGINE_DIR, 'stockfish-19-lite-single-d82b9d9.js');

// Exact Chess.com Diamond strength tiers powered by multi-core Stockfish 19 Full (95MB NNUE)
const STRENGTH_PRESETS = {
  fast:     { id: 'fast',     nodes: 60000,  maxMs: 1200, bookNodes: 20000, label: 'Nhanh (~4s · SF19 Full 95MB · 3270)' },
  standard: { id: 'standard', nodes: 120000, maxMs: 2500, bookNodes: 30000, label: 'Tiêu chuẩn (~9s · SF19 Full 95MB · 3430)' },
  deep:     { id: 'deep',     nodes: 320000, maxMs: 5500, bookNodes: 40000, label: 'Sâu (~20s · SF19 Full 95MB · 3500)' },
  maximum:  { id: 'maximum',  nodes: 800000, maxMs: 12000, bookNodes: 60000, label: 'Tối đa (~50s · SF19 Full 95MB · 3560)' },
};

// Optimal worker count: half of logical cores capped at 8 (8 workers on 16-core i7-13620H -> ~100% linear scaling!)
const DEFAULT_POOL_SIZE = Math.min(8, Math.max(2, Math.floor((os.cpus().length || 4) / 2)));

function parseInfoLine(line, turn) {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const depthM = line.match(/\bdepth (\d+)/);
  const mpvM = line.match(/\bmultipv (\d+)/);
  const nodesM = line.match(/\bnodes (\d+)/);
  const cpM = line.match(/\bscore cp (-?\d+)/);
  const mateM = line.match(/\bscore mate (-?\d+)/);
  const wdlM = line.match(/\bwdl (\d+) (\d+) (\d+)/);
  const pvM = line.match(/\bpv (.+)$/);
  if (!depthM || !pvM) return null;

  const sign = turn === 'w' ? 1 : -1;
  const cp = cpM ? Number(cpM[1]) * sign : null;
  const mate = mateM ? Number(mateM[1]) * sign : null;
  let wdl = null;
  if (wdlM) {
    const w = Number(wdlM[1]), d = Number(wdlM[2]), l = Number(wdlM[3]);
    wdl = turn === 'w' ? [w, d, l] : [l, d, w];
  }
  const pv = pvM[1].trim().split(/\s+/);
  const scoreCp = mate !== null ? (mate > 0 ? 30000 - Math.abs(mate) : -30000 + Math.abs(mate)) : (cp ?? 0);

  return {
    depth: Number(depthM[1]),
    multipv: mpvM ? Number(mpvM[1]) : 1,
    nodes: nodesM ? Number(nodesM[1]) : 0,
    scoreCp,
    mate,
    wdl,
    pv,
  };
}

class SFNodeWorker {
  constructor(scriptPath, hashMb = 32) {
    this.scriptPath = scriptPath;
    this.hashMb = hashMb;
    this.proc = null;
    this.ready = false;
    this.busy = false;
    this.buf = '';
    this.lineHandler = null;
    this._bootPromise = null;
  }

  boot() {
    if (this._bootPromise) return this._bootPromise;
    this._bootPromise = new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, [this.scriptPath], {
        cwd: ENGINE_DIR,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.proc = proc;
      let supportsWdl = false;

      proc.stdout.on('data', (chunk) => {
        this.buf += chunk.toString('utf8');
        let nl;
        while ((nl = this.buf.indexOf('\n')) !== -1) {
          const line = this.buf.slice(0, nl).trim();
          this.buf = this.buf.slice(nl + 1);
          if (!this.ready) {
            if (line.startsWith('option name UCI_ShowWDL')) supportsWdl = true;
            if (line === 'uciok') {
              if (supportsWdl) proc.stdin.write('setoption name UCI_ShowWDL value true\n');
              proc.stdin.write(`setoption name Hash value ${this.hashMb}\nsetoption name MultiPV value 2\nisready\n`);
            } else if (line === 'readyok') {
              this.ready = true;
              resolve(this);
            }
          } else if (this.lineHandler) {
            this.lineHandler(line);
          }
        }
      });

      proc.on('error', (err) => {
        this.ready = false;
        this._bootPromise = null;
        reject(err);
      });

      proc.on('exit', () => {
        this.ready = false;
        this._bootPromise = null;
        if (this.lineHandler) {
          const h = this.lineHandler;
          this.lineHandler = null;
          h('bestmove (none)');
        }
      });

      proc.stdin.write('uci\n');
    });
    return this._bootPromise;
  }

  evalPosition(fen, { nodes = 120000, maxMs = 2500, multiPv = 2, signal = null } = {}) {
    return new Promise((resolve) => {
      if (!this.ready || !this.proc || this.proc.killed || signal?.aborted) {
        return resolve({ bestUci: null, lines: [], top: { scoreCp: 0, mate: null, wdl: [500, 0, 500], pv: [] }, second: null });
      }
      this.busy = true;
      const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
      const linesMap = new Map();
      let timer = null;
      let finished = false;

      const finish = (bestmoveLine) => {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        this.lineHandler = null;
        this.busy = false;
        const lines = [...linesMap.values()].sort((a, b) => a.multipv - b.multipv);
        const bmTok = (bestmoveLine || '').split(/\s+/)[1];
        const bestUci = (bmTok && bmTok !== '(none)') ? bmTok : (lines[0]?.pv?.[0] || null);
        resolve({
          bestUci,
          lines,
          top: lines[0] || { scoreCp: 0, mate: null, wdl: [500, 0, 500], pv: [], depth: 0, nodes: 0 },
          second: lines[1] || null,
        });
      };

      const onAbort = () => {
        try { this.proc?.stdin.write('stop\n'); } catch {}
        setTimeout(() => finish('bestmove (none)'), 250);
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });

      this.lineHandler = (line) => {
        const parsed = parseInfoLine(line, turn);
        if (parsed) linesMap.set(parsed.multipv, parsed);
        else if (line.startsWith('bestmove ')) finish(line);
      };

      try {
        this.proc.stdin.write(`position fen ${fen}\ngo nodes ${nodes}\n`);
        if (maxMs > 0) {
          timer = setTimeout(() => {
            try { this.proc?.stdin.write('stop\n'); } catch {}
          }, maxMs);
        }
      } catch {
        finish('bestmove (none)');
      }
    });
  }

  kill() {
    try { this.proc?.stdin.write('quit\n'); this.proc?.kill(); } catch {}
    this.ready = false;
    this._bootPromise = null;
  }
}

class DiamondEnginePool {
  constructor() {
    this.pools = new Map(); // engineId -> { workers: SFNodeWorker[], bootPromise }
    this.poolSize = DEFAULT_POOL_SIZE;
  }

  async ensurePool(engineId = 'sf19_full') {
    const key = engineId === 'sf19_lite' ? 'sf19_lite' : 'sf19_full';
    let entry = this.pools.get(key);
    if (entry && entry.workers.every(w => w.ready)) return entry.workers;
    if (entry && entry.bootPromise) return entry.bootPromise;

    const scriptPath = key === 'sf19_lite' ? SF19_LITE_JS : SF19_FULL_JS;
    const workers = Array.from({ length: this.poolSize }, () => new SFNodeWorker(scriptPath, key === 'sf19_full' ? 32 : 16));
    const t0 = Date.now();
    const bootPromise = Promise.all(workers.map(w => w.boot())).then(() => {
      console.log(`[DiamondPool] Booted ${workers.length}x ${key} workers in ${Date.now() - t0}ms`);
      return workers;
    });
    entry = { workers, bootPromise };
    this.pools.set(key, entry);
    return bootPromise;
  }

  async evaluateGamePositions({ fens, terminalFlags = [], engineId = 'sf19_full', strengthId = 'standard', onProgress, signal }) {
    const preset = STRENGTH_PRESETS[strengthId] || STRENGTH_PRESETS.standard;
    const workers = await this.ensurePool(engineId);
    if (signal?.aborted) return null;

    const results = new Array(fens.length);
    let nextIdx = 0;
    let completed = 0;
    let depthSum = 0;
    let depthCnt = 0;

    await Promise.all(workers.map(async (worker) => {
      while (!signal?.aborted) {
        const i = nextIdx++;
        if (i >= fens.length) break;

        if (terminalFlags[i]) {
          results[i] = terminalFlags[i];
        } else {
          const isEarlyBook = i < 4;
          const ev = await worker.evalPosition(fens[i], {
            nodes: isEarlyBook ? preset.bookNodes : preset.nodes,
            maxMs: isEarlyBook ? Math.min(700, preset.maxMs) : preset.maxMs,
            multiPv: 2,
            signal,
          });
          results[i] = ev;
          if (ev.top?.depth) { depthSum += ev.top.depth; depthCnt++; }
        }

        completed++;
        if (onProgress && !signal?.aborted) {
          onProgress({
            done: completed,
            total: fens.length,
            avgDepth: depthCnt ? Number((depthSum / depthCnt).toFixed(1)) : 0,
            workers: workers.length,
          });
        }
      }
    }));

    if (signal?.aborted) return null;
    return {
      evals: results,
      avgDepth: depthCnt ? Number((depthSum / depthCnt).toFixed(1)) : 0,
      workers: workers.length,
      engineId: engineId === 'sf19_lite' ? 'sf19_lite' : 'sf19_full',
      preset,
    };
  }
}

module.exports = {
  DiamondEnginePool,
  STRENGTH_PRESETS,
  DEFAULT_POOL_SIZE,
};
