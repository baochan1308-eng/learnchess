// Chess.com Diamond Mastery Suite (Streamlined 4 Modules):
// 1. Khai cuộc (61,195 variations / 103 families from Chess.com eco.json)
// 2. Trung cuộc (16 Middlegame drills vs Stockfish 19)
// 3. Tàn cuộc (16 Endgame drills vs Stockfish 19)
// 4. Phân tích & Đánh giá nước đi (Stockfish 19 Diamond — 95MB Full & 1.6MB Lite)
(() => {
  const { Chess, START_FEN, decodeTCN } = window.ChessCore;
  const SF = window.StockfishClient;
  const BoardUI = window.ChessBoardUI;
  const Sound = window.ChessSound;

  const root = document.getElementById('app-root');
  const modalBackdrop = document.getElementById('modal-backdrop');
  const modalBox = document.getElementById('modal-box');

  const BRILLIANT_DEMO_PGN = `[Event "Opera Game (Brilliant Sacrifice Showcase)"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[WhiteElo "2690"]
[BlackElo "1800"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

  // Auto-upgrade saved settings once to Stockfish 19 Full (95MB Multi-Threaded) + Standard Diamond depth
  if (localStorage.getItem('cc_sf_cfg_v') !== '2') {
    localStorage.setItem('cc_sf_engine', 'sf19_full');
    localStorage.setItem('cc_sf_rev_engine', 'sf19_full');
    localStorage.setItem('cc_sf_rev_str', 'standard');
    localStorage.setItem('cc_sf_depth', '22');
    localStorage.setItem('cc_sf_maxtime', '15');
    localStorage.setItem('cc_sf_cfg_v', '2');
  }

  const state = {
    route: 'analysis',
    theme: localStorage.getItem('cc_board_theme') || 'slate',
    ecoFamilies: [],
    ecoTotal: 61195,
    magnusGames: [],
    featuredGame: null,
    activeBoard: null,
    activeKeyHandler: null,
    drillSkill: Number(localStorage.getItem('cc_drill_skill') || 16),
    sfSettings: {
      enabled: true,
      engineId: localStorage.getItem('cc_sf_engine') || 'sf19_full',
      reviewEngine: localStorage.getItem('cc_sf_rev_engine') || 'sf19_full',
      reviewStrength: localStorage.getItem('cc_sf_rev_str') || 'standard',
      maxTimeSec: Number(localStorage.getItem('cc_sf_maxtime') || 15),
      depth: Number(localStorage.getItem('cc_sf_depth') || 22),
      multiPv: Number(localStorage.getItem('cc_sf_mpv') || 3),
      cloudMax: localStorage.getItem('cc_sf_cloud') === '1',
      showEvalBar: true,
      showBestArrow: true,
      showBadges: true,
    },
  };

  // Validate saved engineId in case old setting existed in localStorage
  if (!SF.ENGINES[state.sfSettings.engineId]) state.sfSettings.engineId = 'sf19_full';
  if (!SF.ENGINES[state.sfSettings.reviewEngine] || state.sfSettings.reviewEngine === 'off') state.sfSettings.reviewEngine = 'sf19_full';

  function cleanupView() {
    SF.stopLiveAnalysis();
    SF.cancelGameReview();
    if (state.activeAutoPlayStop) { state.activeAutoPlayStop(); state.activeAutoPlayStop = null; }
    if (state.activeBoard) { state.activeBoard.destroy(); state.activeBoard = null; }
    if (state.activeKeyHandler) {
      window.removeEventListener('keydown', state.activeKeyHandler);
      state.activeKeyHandler = null;
    }
  }

  function playMoveSound(mv) {
    if (mv.checkmate) Sound.gameEnd();
    else if (mv.check) Sound.check();
    else if (mv.promotion) Sound.promote();
    else if (mv.castle) Sound.castle();
    else if (mv.captured) Sound.capture();
    else Sound.move();
  }

  function openModal(html) {
    modalBox.classList.remove('cc-settings-modal');
    modalBox.innerHTML = html;
    modalBackdrop.classList.add('open');
  }
  function closeModal() {
    modalBox.classList.remove('cc-settings-modal');
    modalBackdrop.classList.remove('open');
  }
  modalBackdrop.addEventListener('click', e => { if (e.target === modalBackdrop) closeModal(); });

  function renderCapturedHtml(pieces) {
    return pieces.map(p => BoardUI.getPieceSvg(p)).join('');
  }

  function formatClock(sec) {
    if (sec === null || sec === undefined || Number.isNaN(sec)) return '—';
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function renderWdlBar(wl) {
    if (!wl) return '';
    const w = Math.round(wl.w || 0), d = Math.round(wl.d || 0), b = Math.max(0, 100 - w - d);
    return `
      <div class="wdl-bar" title="Trắng thắng ${w}% · Hòa ${d}% · Đen thắng ${b}%">
        <div class="wdl-w" style="width:${w}%;">${w >= 18 ? w + '%' : ''}</div>
        <div class="wdl-d" style="width:${d}%;">${d >= 18 ? d + '%' : ''}</div>
        <div class="wdl-b" style="width:${b}%;">${b >= 18 ? b + '%' : ''}</div>
      </div>
    `;
  }

  function parsePGN(pgnText) {
    const headers = {};
    for (const m of pgnText.matchAll(/\[(\w+)\s+"([^"]*)"\]/g)) headers[m[1]] = m[2];
    const clkSecList = [];
    let body = pgnText.replace(/\[[^\]]*\]/g, ' ');
    for (const cm of body.matchAll(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g)) {
      clkSecList.push(Number(cm[1]) * 3600 + Number(cm[2]) * 60 + Number(cm[3]));
    }
    body = body.replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\d+\.+/g, ' ').replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ').trim();
    const c = new Chess(headers.FEN || START_FEN);
    const moves = [];
    for (const tok of body.split(/\s+/).filter(Boolean)) {
      const mv = c.move(tok);
      if (!mv) break;
      moves.push(mv);
    }
    const clocksAfter = [], thinkSecs = [];
    const baseSec = Number((headers.TimeControl || '300').split('+')[0]) || 300;
    const incSec = Number((headers.TimeControl || '300+0').split('+')[1]) || 0;
    let prevW = baseSec, prevB = baseSec;
    for (let i = 0; i < moves.length; i++) {
      if (clkSecList[i] !== undefined) {
        const rem = clkSecList[i];
        clocksAfter.push(rem);
        if (i % 2 === 0) { thinkSecs.push(Math.max(0.1, Number((prevW - rem + (i > 0 ? incSec : 0)).toFixed(1)))); prevW = rem; }
        else { thinkSecs.push(Math.max(0.1, Number((prevB - rem + (i > 1 ? incSec : 0)).toFixed(1)))); prevB = rem; }
      }
    }
    return {
      id: (headers.Link || '').split('/').pop() || ('PGN-' + Date.now().toString().slice(-4)),
      headers: { White: headers.White || 'Trắng', Black: headers.Black || 'Đen', WhiteElo: headers.WhiteElo || '—', BlackElo: headers.BlackElo || '—', TimeControl: headers.TimeControl || '', FEN: headers.FEN || START_FEN },
      tournament: { name: headers.Event || 'Phân tích Stockfish 19' },
      resultMessage: headers.Termination || headers.Result || '',
      moves, clocksAfter, thinkSecs, moveList: c.tcn(),
    };
  }

  function convertArchiveGame(g) {
    if (g.pgn) {
      const parsed = parsePGN(g.pgn);
      if (parsed.moves.length) {
        parsed.id = (g.url || '').split('/').pop() || parsed.id;
        parsed.headers.White = g.white?.username || parsed.headers.White;
        parsed.headers.Black = g.black?.username || parsed.headers.Black;
        parsed.headers.WhiteElo = g.white?.rating || parsed.headers.WhiteElo;
        parsed.headers.BlackElo = g.black?.rating || parsed.headers.BlackElo;
        parsed.tournament = { name: `${(g.time_class || 'live').toUpperCase()} (${g.time_control || ''})` };
        parsed.resultMessage = `${parsed.headers.White}: ${g.white?.result || ''} · ${parsed.headers.Black}: ${g.black?.result || ''}`;
        return parsed;
      }
    }
    return {
      id: (g.url || '').split('/').pop() || 'archive',
      headers: { White: g.white.username, Black: g.black.username, WhiteElo: g.white.rating, BlackElo: g.black.rating },
      tournament: { name: `${g.time_class.toUpperCase()} (${g.time_control})` },
      resultMessage: `${g.white.username}: ${g.white.result} · ${g.black.username}: ${g.black.result}`,
      moves: decodeTCN(g.tcn || ''), moveList: g.tcn || '',
    };
  }

  function hydrateLiveGame(raw) {
    const ts = raw.timestamps || [];
    const baseSec = raw.baseTimeSec || Number((raw.headers?.TimeControl || '300').split('+')[0]) || 300;
    const incSec = raw.incrementSec ?? (Number((raw.headers?.TimeControl || '300+0').split('+')[1]) || 0);
    const clocksAfter = [], thinkSecs = [];
    let prevW = baseSec, prevB = baseSec;
    for (let i = 0; i < ts.length; i++) {
      const rem = ts[i] / 10;
      clocksAfter.push(rem);
      if (i % 2 === 0) { thinkSecs.push(Math.max(0.1, Number((prevW - rem + (i > 0 ? incSec : 0)).toFixed(1)))); prevW = rem; }
      else { thinkSecs.push(Math.max(0.1, Number((prevB - rem + (i > 1 ? incSec : 0)).toFixed(1)))); prevB = rem; }
    }
    return { ...raw, clocksAfter, thinkSecs };
  }

  // Friendly Chess.com Coach Nadia-style vector SVG avatar (crisp at all DPIs)
  const COACH_AVATAR_SVG = `
    <svg width="62" height="62" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="32" cy="34" r="28" fill="#2d333d" opacity="0.55"/>
      <path d="M14 62C14 51 22 46 32 46C42 46 50 51 50 62H14Z" fill="#cfd4dc"/>
      <path d="M27 46L32 54L37 46H27Z" fill="#ffffff"/>
      <path d="M18 28C18 15 24 10 32 10C40 10 46 15 46 28V43C46 46 42 48 39 48H25C22 48 18 46 18 43V28Z" fill="#242322"/>
      <rect x="28" y="39" width="8" height="9" rx="3" fill="#f3cbb0"/>
      <ellipse cx="32" cy="28" rx="11.5" ry="13.5" fill="#f7d5bd"/>
      <path d="M20.5 26C21 17 26 13 32 13C38 13 43 17 43.5 26C40 21 36 19 32 19C28 19 24 21 20.5 26Z" fill="#242322"/>
      <circle cx="27.5" cy="27.5" r="1.7" fill="#1f1e1d"/>
      <circle cx="36.5" cy="27.5" r="1.7" fill="#1f1e1d"/>
      <path d="M25 24.5Q27.5 23 30 24.5" stroke="#2d2724" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M34 24.5Q36.5 23 39 24.5" stroke="#2d2724" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M28 34Q32 37.5 36 34" stroke="#b95c50" stroke-width="1.8" stroke-linecap="round" fill="none"/>
      <circle cx="24" cy="31" r="2" fill="#f3a89c" opacity="0.45"/>
      <circle cx="40" cy="31" r="2" fill="#f3a89c" opacity="0.45"/>
    </svg>
  `;

  const REVIEW_STAR_SVG = `<svg width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11.5" fill="#81b64c"/><path d="M12 4.6l2.15 4.35 4.8.7-3.48 3.38.82 4.78L12 15.55 7.71 17.81l.82-4.78L5.05 9.65l4.8-.7z" fill="#fff"/></svg>`;
  const SKILL_STAR_SVG = `<svg width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11.5" fill="#2997e6"/><path d="M12 4.6l2.15 4.35 4.8.7-3.48 3.38.82 4.78L12 15.55 7.71 17.81l.82-4.78L5.05 9.65l4.8-.7z" fill="#fff"/></svg>`;

  function syncSidebar() {
    document.querySelectorAll('#sidebar-nav .nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.route === state.route);
    });
  }

  function navigate(route, params = {}) {
    cleanupView();
    root.scrollTop = 0;
    state.route = route;
    syncSidebar();
    if (route === 'openings') renderOpenings(params);
    else if (route === 'middlegame') renderDrillWorkspace('middlegame', params.index || 0);
    else if (route === 'endgame') renderDrillWorkspace('endgame', params.index || 0);
    else if (route === 'analysis') {
      if (!params.game) {
        renderAnalysisFinder();
      } else {
        const defaultTab = params.initialTab || 'analysis';
        renderAnalysis(params.game, { autoReview: !!params.autoReview, initialTab: defaultTab, flipped: !!params.flipped });
      }
    }
  }

  // =========================================================================================
  // MODULE 1: KHAI CUỘC — TẤT CẢ 61.195 BIẾN THỂ & 103 HỌ KHAI CUỘC (CHESS.COM ECO.JSON)
  // =========================================================================================
  function renderOpenings() {
    document.title = 'Khai cuộc & 61.195 Biến thể - learnchezz';

    let chess = new Chess();
    let activeTab = 'library'; // 'library' | 'tree' | 'train'
    let selectedFamily = '';
    let selectedEco = '';
    let searchQuery = '';
    let searchOffset = 0;

    // Selected Opening Line state
    let selectedOpening = {
      c: 'C50',
      n: 'Italian Game: Giuoco Piano',
      m: '1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5',
      ml: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5',
      ev: 0.25,
      wl: { w: 38, d: 28, b: 34 },
    };
    let linePositions = [new Chess()];
    let lineMoves = [];
    let curPly = 0;

    // Training sub-mode inside 'train' tab: 'study' | 'drill' | 'play_sf'
    let trainMode = 'study';
    let userColor = 'w';
    let drillStep = 0;
    let drillStreak = 0;
    let sfThinking = false;
    let playTurnStart = performance.now();
    let playThinkSecs = [];

    root.innerHTML = `
      <div class="play-layout" style="gap:16px;">
        <div class="board-stage">
          <div class="eval-bar-wrap" id="op-eval-wrap" style="width:26px;">
            <div class="eval-bar-white" id="op-eval-fill" style="height:50%;"></div>
            <div class="eval-bar-label top" id="op-eval-top"></div>
            <div class="eval-bar-label bot" id="op-eval-bot">0.0</div>
          </div>

          <div class="board-column">
            <div class="player-strip">
              <div class="player-info">
                <div class="player-ava">📖</div>
                <div style="min-width:0;">
                  <div class="player-name" id="op-head-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Italian Game: Giuoco Piano</div>
                  <div style="font-size:12px;color:var(--text-secondary);" id="op-head-sub">ECO C50 · 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5</div>
                </div>
              </div>
              <span id="op-sf-badge" style="font-family:Consolas;font-size:12px;color:var(--green);font-weight:800;">SF 19</span>
            </div>

            <div id="op-board"></div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
              <div style="flex:1;" id="op-wdl-wrap">${renderWdlBar(selectedOpening.wl)}</div>
              <div style="display:flex;gap:6px;">
                <button class="btn-dark" id="op-btn-flip" style="padding:5px 10px;font-size:12px;">⇅ Lật</button>
                <button class="btn-dark" id="op-btn-hint" style="padding:5px 10px;font-size:12px;">💡 Gợi ý</button>
                <button class="btn-dark" id="op-btn-to-analysis" style="padding:5px 10px;font-size:12px;color:var(--green);">⭐ Đánh giá SF19</button>
              </div>
            </div>
          </div>
        </div>

        <aside class="an-panel">
          <div class="an-header">
            <span>📖 Khai cuộc &amp; Biến thể</span>
            <span class="diamond-pill">${state.ecoTotal.toLocaleString('vi-VN')} LINES</span>
          </div>

          <div class="an-tabs" style="grid-template-columns:repeat(3,1fr);" id="op-tabs">
            <button class="an-tab active" data-otab="library"><span class="ti">📚</span><span>Thư viện (61k)</span></button>
            <button class="an-tab" data-otab="tree"><span class="ti">🌳</span><span>Cây biến thể</span></button>
            <button class="an-tab" data-otab="train"><span class="ti">🎯</span><span>Học &amp; Đấu SF19</span></button>
          </div>

          <div class="an-engine-bar">
            <span id="op-mode-status" style="font-weight:700;color:#e4e4e7;">🎓 Chọn khai cuộc bất kỳ để học hoặc luyện</span>
            <span id="op-sf-depth" style="font-family:Consolas;color:#d6d8dd;font-weight:700;">Stockfish 19</span>
          </div>

          <div class="an-body" id="op-tab-body"></div>

          <div class="an-bottom">
            <div class="an-nav-btns">
              <button id="op-first" title="Nước đầu">⏮</button>
              <button id="op-prev" title="Lùi">◀</button>
              <button id="op-next" title="Tiến">▶</button>
              <button id="op-last" title="Cuối biến thể">⏭</button>
            </div>
          </div>
        </aside>
      </div>
    `;

    const board = new BoardUI.Board(document.getElementById('op-board'), {
      chess,
      theme: state.theme,
      onMove: handleBoardMove,
    });
    state.activeBoard = board;

    function updateEvalBar(scoreCp, mate, wdl) {
      const wrap = document.getElementById('op-eval-wrap');
      const fill = document.getElementById('op-eval-fill');
      const topLbl = document.getElementById('op-eval-top');
      const botLbl = document.getElementById('op-eval-bot');
      if (!fill || !wrap) return;
      const pct = SF.evalToWhiteWinPct(scoreCp, mate, wdl);
      const lbl = SF.formatBarEval(scoreCp, mate);
      wrap.style.justifyContent = board.flipped ? 'flex-start' : 'flex-end';
      fill.style.height = pct + '%';
      const wWin = scoreCp >= 0;
      topLbl.style.color = board.flipped ? '#1d1c1a' : '#f0efe9';
      botLbl.style.color = board.flipped ? '#f0efe9' : '#1d1c1a';
      topLbl.textContent = (board.flipped ? wWin : !wWin) ? lbl : '';
      botLbl.textContent = (board.flipped ? !wWin : wWin) ? lbl : '';
    }

    function runLiveSfOnOpening(fen) {
      if (!state.sfSettings.enabled || state.sfSettings.engineId === 'off') return;
      SF.startLiveAnalysis(fen, {
        engineId: state.sfSettings.engineId,
        depth: 16,
        maxTimeSec: 5,
        multiPv: 2,
        onUpdate: (info) => {
          const dEl = document.getElementById('op-sf-depth');
          if (dEl) dEl.textContent = `depth=${info.depth} | ${info.engineName}`;
          const bEl = document.getElementById('op-sf-badge');
          if (bEl && info.top) bEl.textContent = SF.formatEval(info.top.scoreCp, info.top.mate);
          if (info.top) updateEvalBar(info.top.scoreCp, info.top.mate, info.top.wdl);
        },
        onDone: (info) => {
          if (info.top) updateEvalBar(info.top.scoreCp, info.top.mate, info.top.wdl);
        }
      });
    }

    function loadOpeningLine(entry, { switchToTab = null, goToEnd = true } = {}) {
      selectedOpening = entry;
      const c = new Chess();
      linePositions = [c.clone()];
      lineMoves = [];
      const ucis = (entry.ml || '').trim().split(/\s+/).filter(Boolean);
      for (const u of ucis) {
        const mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        if (!mv) break;
        lineMoves.push(mv);
        linePositions.push(c.clone());
      }
      document.getElementById('op-head-title').textContent = entry.n || 'Khai cuộc';
      document.getElementById('op-head-sub').textContent = `ECO ${entry.c || '—'} · ${entry.m || ''}`;
      document.getElementById('op-wdl-wrap').innerHTML = renderWdlBar(entry.wl);

      if (switchToTab) activeTab = switchToTab;
      if (trainMode === 'drill') startDrill();
      else if (trainMode === 'play_sf') startPlayFromOpening();
      else gotoOpPly(goToEnd ? lineMoves.length : 0);
    }

    function gotoOpPly(p) {
      curPly = Math.max(0, Math.min(p, linePositions.length - 1));
      chess = linePositions[curPly].clone();
      board.chess = chess;
      board.interactive = true;
      board.allowedColor = null;
      board.lastMove = curPly > 0 ? { from: lineMoves[curPly - 1].from, to: lineMoves[curPly - 1].to } : null;
      board.setMoveBadge(null);

      // In Study mode, show green arrow for the NEXT book move in the variation!
      if (curPly < lineMoves.length) {
        const nxt = lineMoves[curPly];
        board.setEngineArrow({ from: nxt.from, to: nxt.to, color: 'rgba(129,182,76,0.88)' });
      } else {
        board.setEngineArrow(null);
      }
      board.render();
      runLiveSfOnOpening(chess.fen());
      if (activeTab === 'tree') renderTreeTab();
      else if (activeTab === 'train') renderTrainTab();
    }

    function startDrill() {
      trainMode = 'drill';
      drillStep = 0;
      chess = new Chess();
      board.chess = chess;
      board.flipped = (userColor === 'b');
      board.interactive = true;
      board.allowedColor = userColor;
      board.lastMove = null;
      board.setMoveBadge(null);
      board.setEngineArrow(null);
      board.render();
      document.getElementById('op-mode-status').textContent = `🧠 Luyện nhớ: Cầm ${userColor === 'w' ? 'Trắng' : 'Đen'} (0/${lineMoves.length})`;
      renderTrainTab();
      if (userColor === 'b' && lineMoves.length > 0) {
        setTimeout(() => playDrillOpponentMove(), 350);
      }
    }

    function playDrillOpponentMove() {
      if (trainMode !== 'drill' || drillStep >= lineMoves.length) return;
      const expected = lineMoves[drillStep];
      const applied = chess.move({ from: expected.from, to: expected.to, promotion: expected.promotion });
      if (applied) {
        drillStep++;
        board.lastMove = { from: applied.from, to: applied.to };
        board.render();
        playMoveSound(applied);
        document.getElementById('op-mode-status').textContent = `🧠 Luyện nhớ: Đi nước tiếp theo (${drillStep}/${lineMoves.length})`;
        if (drillStep >= lineMoves.length) finishDrillSuccess();
      }
    }

    function finishDrillSuccess() {
      drillStreak++;
      Sound.puzzleOk();
      document.getElementById('op-mode-status').innerHTML = `<span style="color:#26c2a3;">✅ Thuộc lòng biến thể! (Chuỗi: ${drillStreak})</span>`;
      renderTrainTab();
    }

    function startPlayFromOpening() {
      trainMode = 'play_sf';
      playThinkSecs = [];
      playTurnStart = performance.now();
      chess = linePositions[linePositions.length - 1].clone();
      board.chess = chess;
      board.flipped = (userColor === 'b');
      board.interactive = true;
      board.allowedColor = userColor;
      board.lastMove = lineMoves.length ? { from: lineMoves.at(-1).from, to: lineMoves.at(-1).to } : null;
      board.setMoveBadge(null);
      board.setEngineArrow(null);
      board.render();
      document.getElementById('op-mode-status').textContent = `⚔️ Đấu với Stockfish 19 (Skill ${state.drillSkill}/20)`;
      renderTrainTab();
      runLiveSfOnOpening(chess.fen());
      if (chess.turn !== userColor) triggerSfOpponentReply();
    }

    async function triggerSfOpponentReply() {
      if (sfThinking || chess.status().over) return;
      sfThinking = true;
      document.getElementById('op-mode-status').textContent = '🐟 Stockfish 19 đang suy nghĩ...';
      const uci = await SF.getOpponentMove(chess.fen(), { engineId: state.sfSettings.engineId, skill: state.drillSkill, movetime: 450 });
      sfThinking = false;
      if (state.route !== 'openings' || trainMode !== 'play_sf' || !uci || uci === '(none)') return;
      const mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (mv) {
        playThinkSecs.push(0.5);
        playTurnStart = performance.now();
        board.lastMove = { from: mv.from, to: mv.to };
        board.render();
        playMoveSound(mv);
        runLiveSfOnOpening(chess.fen());
        const st = chess.status();
        document.getElementById('op-mode-status').textContent = st.over
          ? (st.winner === 'draw' ? `Hòa cờ (${st.reason})` : `${st.winner === 'w' ? 'Trắng' : 'Đen'} thắng (${st.reason})!`)
          : `Stockfish 19 đi ${mv.san} — Đến lượt bạn!`;
        renderTrainTab();
      }
    }

    function handleBoardMove(mv) {
      if (trainMode === 'drill') {
        const expected = lineMoves[drillStep];
        if (!expected) return;
        if (mv.uci === expected.uci) {
          drillStep++;
          playMoveSound(mv);
          board.setMoveBadge({ sq: mv.to, key: 'best', glyph: '★', color: '#81b64c', bg: 'rgba(129,182,76,0.42)' });
          if (drillStep >= lineMoves.length) {
            finishDrillSuccess();
          } else {
            document.getElementById('op-mode-status').textContent = `✅ Chuẩn (${mv.san})! (${drillStep}/${lineMoves.length})`;
            setTimeout(() => playDrillOpponentMove(), 340);
          }
        } else {
          Sound.puzzleWrong();
          board.setMoveBadge({ sq: mv.to, key: 'mistake', glyph: '?', color: '#e58f2a', bg: 'rgba(229,143,42,0.45)' });
          document.getElementById('op-mode-status').innerHTML = `<span style="color:#ffa43b;">❌ Chưa đúng biến thể (${mv.san})! Bấm Gợi ý nếu quên.</span>`;
          setTimeout(() => { chess.undo(); board.setMoveBadge(null); board.render(); }, 450);
        }
        return;
      }

      if (trainMode === 'play_sf') {
        playThinkSecs.push(Math.max(0.2, Number(((performance.now() - playTurnStart) / 1000).toFixed(1))));
        playTurnStart = performance.now();
        playMoveSound(mv);
        runLiveSfOnOpening(chess.fen());
        renderTrainTab();
        if (!chess.status().over && chess.turn !== userColor) triggerSfOpponentReply();
        return;
      }

      // Free exploration / Tree walking on board!
      playMoveSound(mv);
      // Trim future line & append played move
      linePositions = linePositions.slice(0, curPly + 1);
      lineMoves = lineMoves.slice(0, curPly);
      lineMoves.push(mv);
      linePositions.push(chess.clone());
      curPly = lineMoves.length;
      const ml = lineMoves.map(m => m.uci).join(' ');
      fetch('/api/eco/tree?ml=' + encodeURIComponent(ml)).then(r => r.json()).then(data => {
        if (data.current) {
          selectedOpening = data.current;
          document.getElementById('op-head-title').textContent = data.current.n;
          document.getElementById('op-head-sub').textContent = `ECO ${data.current.c} · ${data.current.m}`;
          document.getElementById('op-wdl-wrap').innerHTML = renderWdlBar(data.current.wl);
        }
        if (activeTab === 'tree') renderTreeTab(data);
      }).catch(() => {});
      runLiveSfOnOpening(chess.fen());
    }

    async function renderLibraryTab() {
      const body = document.getElementById('op-tab-body');
      body.innerHTML = `
        <div class="review-pad" style="gap:10px;">
          <input id="op-search-inp" value="${searchQuery}" placeholder="Tìm trong 61.195 khai cuộc & biến thể (vd: Najdorf, Evans, London, Caro)..." style="width:100%;padding:8px 10px;border-radius:7px;background:#141619;border:1px solid rgba(255,255,255,0.14);color:#fff;font-size:13px;" />
          <div class="eco-chip-row" id="op-eco-chips">
            ${[['','Tất cả (61k)'],['A','A: Cánh'],['B','B: Nửa mở'],['C','C: Mở 1.e4 e5'],['D','D: Đóng 1.d4 d5'],['E','E: Ấn Độ']].map(([k, lbl]) => `
              <button class="eco-chip ${selectedEco === k && !selectedFamily ? 'active' : ''}" data-eco="${k}">${lbl}</button>
            `).join('')}
            ${selectedFamily ? `<button class="eco-chip active" id="btn-clear-fam">✕ ${selectedFamily}</button>` : ''}
          </div>
          <div id="op-lib-results" style="display:flex;flex-direction:column;gap:6px;"></div>
        </div>
      `;

      const resBox = document.getElementById('op-lib-results');

      async function loadResults() {
        // When no search query, no eco filter, and no family selected -> show ALL 103 Opening Families first!
        if (!searchQuery && !selectedEco && !selectedFamily) {
          resBox.innerHTML = `
            <div style="font-size:12px;color:var(--text-secondary);margin-bottom:2px;">Tất cả <b>${state.ecoFamilies.length} họ khai cuộc</b> (${state.ecoTotal.toLocaleString('vi-VN')} biến thể):</div>
            ${state.ecoFamilies.map(f => `
              <div class="var-item" data-fam="${f.name.replace(/"/g, '&quot;')}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <b style="font-size:13px;color:#fff;">${f.name}</b>
                  <span style="font-size:11px;font-weight:800;color:var(--green);white-space:nowrap;">${f.count.toLocaleString('vi-VN')} biến thể</span>
                </div>
                <div style="font-size:11.5px;color:var(--text-muted);font-family:Consolas;">${f.ecoMin}–${f.ecoMax} · ${f.sampleMoves}</div>
              </div>
            `).join('')}
          `;
          resBox.querySelectorAll('[data-fam]').forEach(el => {
            el.onclick = () => {
              selectedFamily = el.dataset.fam;
              searchOffset = 0;
              renderLibraryTab();
            };
          });
          return;
        }

        resBox.innerHTML = '<div style="font-size:12px;color:var(--text-secondary);">Đang tải biến thể...</div>';
        const qs = new URLSearchParams({ q: searchQuery, eco: selectedEco, family: selectedFamily, limit: '50', offset: String(searchOffset) });
        const data = await (await fetch('/api/eco/search?' + qs)).json();
        resBox.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--text-secondary);">
            <span>Tìm thấy <b>${data.total.toLocaleString('vi-VN')}</b> biến thể ${selectedFamily ? `trong <b>${selectedFamily}</b>` : ''}</span>
            <span>Trang ${Math.floor(searchOffset / 50) + 1}/${Math.max(1, Math.ceil(data.total / 50))}</span>
          </div>
          ${data.items.map((it, idx) => `
            <div class="var-item ${selectedOpening?.ml === it.ml ? 'active' : ''}" data-item-idx="${idx}">
              <div style="display:flex;justify-content:space-between;gap:6px;">
                <b style="font-size:12.5px;color:#fff;">${it.n}</b>
                <span style="font-family:Consolas;font-size:11px;color:var(--green);font-weight:800;">${it.c}</span>
              </div>
              <div style="font-size:11.5px;color:#c7cbd1;font-family:Consolas;">${it.m}</div>
              ${renderWdlBar(it.wl)}
            </div>
          `).join('')}
          ${data.total > 50 ? `
            <div style="display:flex;gap:8px;margin-top:6px;">
              <button class="btn-dark" id="op-pg-prev" style="flex:1;padding:6px;font-size:12px;" ${searchOffset === 0 ? 'disabled' : ''}>← Trước</button>
              <button class="btn-dark" id="op-pg-next" style="flex:1;padding:6px;font-size:12px;" ${searchOffset + 50 >= data.total ? 'disabled' : ''}>Sau →</button>
            </div>
          ` : ''}
        `;
        resBox.querySelectorAll('[data-item-idx]').forEach(el => {
          el.onclick = () => {
            const entry = data.items[Number(el.dataset.itemIdx)];
            trainMode = 'study';
            loadOpeningLine(entry, { switchToTab: 'train', goToEnd: true });
          };
        });
        document.getElementById('op-pg-prev')?.addEventListener('click', () => { searchOffset = Math.max(0, searchOffset - 50); loadResults(); });
        document.getElementById('op-pg-next')?.addEventListener('click', () => { searchOffset += 50; loadResults(); });
      }

      document.getElementById('op-search-inp').oninput = (e) => {
        searchQuery = e.target.value.trim();
        searchOffset = 0;
        loadResults();
      };
      document.querySelectorAll('#op-eco-chips [data-eco]').forEach(b => {
        b.onclick = () => { selectedEco = b.dataset.eco; selectedFamily = ''; searchOffset = 0; renderLibraryTab(); };
      });
      document.getElementById('btn-clear-fam')?.addEventListener('click', () => { selectedFamily = ''; searchOffset = 0; renderLibraryTab(); });
      loadResults();
    }

    async function renderTreeTab(preloaded = null) {
      const body = document.getElementById('op-tab-body');
      const curMl = lineMoves.slice(0, curPly).map(m => m.uci).join(' ');
      const data = preloaded || await (await fetch('/api/eco/tree?ml=' + encodeURIComponent(curMl))).json();
      const cPos = linePositions[curPly] || new Chess();

      body.innerHTML = `
        <div class="review-pad" style="gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:12.5px;font-weight:800;color:var(--green);">🌳 Tất cả biến thể tiếp theo (${data.children.length})</span>
            <button class="btn-dark" id="btn-tree-reset" style="padding:4px 8px;font-size:11.5px;">↺ Từ đầu</button>
          </div>
          <div style="font-size:11.5px;color:var(--text-muted);font-family:Consolas;">
            ${curPly ? lineMoves.slice(0, curPly).map((m, i) => (i % 2 === 0 ? `${Math.floor(i/2)+1}.` : '') + m.san).join(' ') : 'Thế cờ xuất phát (Chọn 1.e4, 1.d4, 1.c4, 1.Nf3...)'}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${data.children.length ? data.children.map((ch, idx) => {
              const tmp = cPos.clone();
              const mv = tmp.move({ from: ch.uci.slice(0, 2), to: ch.uci.slice(2, 4), promotion: ch.uci[4] });
              const san = mv ? mv.san : ch.uci;
              return `
                <div class="var-item" data-ch-idx="${idx}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <span style="font-weight:900;font-size:14px;color:var(--green);min-width:48px;">${san}</span>
                    <span style="flex:1;font-size:12px;color:#e4e4e7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${ch.exact.n}</span>
                    <span style="font-size:11px;color:var(--text-muted);white-space:nowrap;">${ch.variationsCount.toLocaleString('vi-VN')} nhánh</span>
                  </div>
                  ${renderWdlBar(ch.exact.wl)}
                </div>
              `;
            }).join('') : '<div style="font-size:12.5px;color:var(--text-muted);padding:12px;">Hết sách lý thuyết cho nhánh này — chuyển sang tab <b>Học & Đấu SF19</b> để đấu tiếp với Stockfish 19!</div>'}
          </div>
        </div>
      `;

      document.getElementById('btn-tree-reset').onclick = () => {
        trainMode = 'study';
        linePositions = [new Chess()];
        lineMoves = [];
        gotoOpPly(0);
      };
      body.querySelectorAll('[data-ch-idx]').forEach(el => {
        el.onclick = () => {
          const ch = data.children[Number(el.dataset.chIdx)];
          const mv = board.chess.move({ from: ch.uci.slice(0, 2), to: ch.uci.slice(2, 4), promotion: ch.uci[4] });
          if (mv) {
            board.lastMove = { from: mv.from, to: mv.to };
            board.render();
            handleBoardMove(mv);
          }
        };
      });
    }

    function renderTrainTab() {
      const body = document.getElementById('op-tab-body');
      body.innerHTML = `
        <div class="review-pad" style="gap:10px;">
          <div class="mode-pills">
            <button class="mode-pill ${trainMode === 'study' ? 'active' : ''}" data-tm="study">🎓 Học từng nước</button>
            <button class="mode-pill ${trainMode === 'drill' ? 'active' : ''}" data-tm="drill">🧠 Luyện nhớ</button>
            <button class="mode-pill ${trainMode === 'play_sf' ? 'active' : ''}" data-tm="play_sf">⚔️ Đấu SF19</button>
          </div>

          <div class="coach-bubble">
            <div class="coach-ava">${trainMode === 'study' ? '🎓' : (trainMode === 'drill' ? '🧠' : '🐟')}</div>
            <div style="font-size:12.5px;">
              <b>${selectedOpening.n}</b> <span style="color:var(--green);">(${selectedOpening.c || 'ECO'})</span><br/>
              <span style="color:#c7cbd1;font-family:Consolas;">${selectedOpening.m || ''}</span>
            </div>
          </div>

          ${trainMode !== 'study' ? `
            <div style="display:flex;gap:8px;align-items:center;">
              <button class="btn-dark" id="btn-pick-w" style="flex:1;padding:7px;${userColor === 'w' ? 'border-color:var(--green);' : ''}">♔ Cầm Trắng</button>
              <button class="btn-dark" id="btn-pick-b" style="flex:1;padding:7px;${userColor === 'b' ? 'border-color:var(--green);' : ''}">♚ Cầm Đen</button>
            </div>
          ` : ''}

          ${trainMode === 'play_sf' ? `
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:12.5px;">
              <span>Sức cờ Stockfish 19 đối thủ:</span>
              <select id="sel-op-skill" class="cc-set-select" style="width:170px;padding:5px 8px;font-size:12px;">
                <option value="6" ${state.drillSkill === 6 ? 'selected' : ''}>Trung cấp (1500)</option>
                <option value="12" ${state.drillSkill === 12 ? 'selected' : ''}>Câu lạc bộ (2000)</option>
                <option value="16" ${state.drillSkill === 16 ? 'selected' : ''}>Kiện tướng (2500)</option>
                <option value="20" ${state.drillSkill === 20 ? 'selected' : ''}>Stockfish 19 Tối đa</option>
              </select>
            </div>
          ` : ''}

          <div class="move-list-box" style="min-height:150px;">
            ${(trainMode === 'play_sf' ? chess.history.map(h => h.move) : lineMoves).length ? (() => {
              const arr = trainMode === 'play_sf' ? chess.history.map(h => h.move) : lineMoves;
              let h = '';
              for (let i = 0; i < arr.length; i += 2) {
                const w = arr[i], b = arr[i + 1];
                const curIdx = trainMode === 'drill' ? drillStep : (trainMode === 'play_sf' ? arr.length : curPly);
                h += `<div class="ml-row">
                  <span class="ml-num">${Math.floor(i / 2) + 1}.</span>
                  <span class="ml-cell ${curIdx === i + 1 ? 'cur' : ''}" data-op-ply="${i + 1}">${w.san}</span>
                  <span class="ml-cell ${curIdx === i + 2 ? 'cur' : ''}" data-op-ply="${b ? i + 2 : ''}">${b ? b.san : ''}</span>
                </div>`;
              }
              return h;
            })() : '<div style="color:var(--text-muted);text-align:center;padding:20px;">Chưa có nước đi</div>'}
          </div>

          <div style="display:flex;gap:8px;">
            <button class="btn-dark" id="btn-op-restart" style="flex:1;">↺ Làm lại</button>
            <button class="btn-green" id="btn-op-review-now" style="flex:1;">⭐ Đánh giá SF19</button>
          </div>
        </div>
      `;

      body.querySelectorAll('[data-tm]').forEach(b => {
        b.onclick = () => {
          trainMode = b.dataset.tm;
          if (trainMode === 'study') gotoOpPly(0);
          else if (trainMode === 'drill') startDrill();
          else startPlayFromOpening();
        };
      });
      document.getElementById('btn-pick-w')?.addEventListener('click', () => { userColor = 'w'; trainMode === 'drill' ? startDrill() : startPlayFromOpening(); });
      document.getElementById('btn-pick-b')?.addEventListener('click', () => { userColor = 'b'; trainMode === 'drill' ? startDrill() : startPlayFromOpening(); });
      document.getElementById('sel-op-skill')?.addEventListener('change', (e) => { state.drillSkill = Number(e.target.value); localStorage.setItem('cc_drill_skill', String(state.drillSkill)); });
      document.getElementById('btn-op-restart').onclick = () => {
        if (trainMode === 'drill') startDrill();
        else if (trainMode === 'play_sf') startPlayFromOpening();
        else gotoOpPly(0);
      };
      document.getElementById('btn-op-review-now').onclick = () => sendOpeningToAnalysis();
      if (trainMode === 'study') {
        body.querySelectorAll('[data-op-ply]').forEach(el => { if (el.dataset.opPly) el.onclick = () => gotoOpPly(Number(el.dataset.opPly)); });
      }
    }

    function sendOpeningToAnalysis() {
      const mvs = (trainMode === 'play_sf' && chess.history.length) ? chess.history.map(h => h.move) : lineMoves;
      navigate('analysis', {
        game: {
          id: 'Opening-' + (selectedOpening.c || 'ECO'),
          headers: { White: 'Trắng', Black: trainMode === 'play_sf' ? 'Stockfish 19' : 'Đen', WhiteElo: '—', BlackElo: '3500' },
          tournament: { name: selectedOpening.n || 'Luyện khai cuộc' },
          moves: mvs,
          thinkSecs: playThinkSecs.length ? playThinkSecs : undefined,
        },
        autoReview: mvs.length > 0,
      });
    }

    // Bind tab & nav events
    document.querySelectorAll('#op-tabs .an-tab').forEach(btn => {
      btn.onclick = () => {
        activeTab = btn.dataset.otab;
        document.querySelectorAll('#op-tabs .an-tab').forEach(b => b.classList.toggle('active', b.dataset.otab === activeTab));
        if (activeTab === 'library') renderLibraryTab();
        else if (activeTab === 'tree') renderTreeTab();
        else renderTrainTab();
      };
    });
    document.getElementById('op-first').onclick = () => { trainMode = 'study'; gotoOpPly(0); };
    document.getElementById('op-prev').onclick = () => { trainMode = 'study'; gotoOpPly(curPly - 1); };
    document.getElementById('op-next').onclick = () => { trainMode = 'study'; gotoOpPly(curPly + 1); };
    document.getElementById('op-last').onclick = () => { trainMode = 'study'; gotoOpPly(linePositions.length - 1); };
    document.getElementById('op-btn-flip').onclick = () => board.flip();
    document.getElementById('op-btn-to-analysis').onclick = sendOpeningToAnalysis;
    document.getElementById('op-btn-hint').onclick = () => {
      if (trainMode === 'drill' && lineMoves[drillStep]) {
        const exp = lineMoves[drillStep];
        board.setEngineArrow({ from: exp.from, to: exp.to, color: 'rgba(38,194,163,0.92)' });
        document.getElementById('op-mode-status').innerHTML = `💡 Gợi ý biến thể: <b style="color:#26c2a3;">${exp.san}</b>`;
      } else {
        SF.startLiveAnalysis(chess.fen(), {
          engineId: state.sfSettings.engineId, depth: 14, maxTimeSec: 2, multiPv: 1,
          onDone: (res) => {
            if (res.bestmove) {
              board.setEngineArrow({ from: res.bestmove.slice(0, 2), to: res.bestmove.slice(2, 4), color: 'rgba(129,182,76,0.92)' });
              document.getElementById('op-mode-status').innerHTML = `💡 Stockfish 19 gợi ý: <b style="color:var(--green);">${SF.uciPvToSan(chess.fen(), [res.bestmove], 1)}</b>`;
            }
          }
        });
      }
    };

    loadOpeningLine(selectedOpening, { goToEnd: true });
    renderLibraryTab();
  }

  // =========================================================================================
  // MODULE 2 & 3: TRUNG CUỘC (16 CHUYÊN ĐỀ) & TÀN CUỘC (16 CHUYÊN ĐỀ) VS STOCKFISH 19
  // =========================================================================================
  function renderDrillWorkspace(kind, idx = 0) {
    const isEnd = (kind === 'endgame');
    const list = isEnd ? window.ENDGAME_DRILLS : window.MIDDLEGAME_DRILLS;
    const drill = list[idx % list.length];
    const categories = ['Tất cả', ...new Set(list.map(d => d.category))];
    let activeCat = 'Tất cả';

    document.title = `${isEnd ? 'Tàn cuộc' : 'Trung cuộc'}: ${drill.title} - learnchezz`;

    const chess = new Chess(drill.fen);
    const userColor = drill.side || chess.turn;
    let sfThinking = false;
    let overMsg = null;
    let turnStart = performance.now();
    const thinkSecs = [];

    root.innerHTML = `
      <div class="play-layout" style="gap:16px;">
        <div class="board-stage">
          <div class="eval-bar-wrap" style="width:26px;">
            <div class="eval-bar-white" id="dr-eval-fill" style="height:50%;"></div>
            <div class="eval-bar-label top" id="dr-eval-top"></div>
            <div class="eval-bar-label bot" id="dr-eval-bot">0.0</div>
          </div>

          <div class="board-column">
            <div class="player-strip">
              <div class="player-info">
                <div class="player-ava">🐟</div>
                <div>
                  <div class="player-name">Stockfish 19 <span class="player-rating">(Skill ${state.drillSkill}/20)</span></div>
                  <div class="captured-strip" id="dr-top-cap"></div>
                </div>
              </div>
              <span id="dr-eval-chip" class="eval-chip white">0.00</span>
            </div>

            <div id="dr-board"></div>

            <div class="player-strip">
              <div class="player-info">
                <div class="player-ava">${isEnd ? '👑' : '⚔️'}</div>
                <div>
                  <div class="player-name">Bạn (${userColor === 'w' ? 'Cầm Trắng' : 'Cầm Đen'})</div>
                  <div class="captured-strip" id="dr-bot-cap"></div>
                </div>
              </div>
              <select id="dr-skill-sel" class="cc-set-select" style="width:170px;padding:5px 8px;font-size:12px;">
                <option value="6" ${state.drillSkill === 6 ? 'selected' : ''}>SF19 Trung cấp (1500)</option>
                <option value="12" ${state.drillSkill === 12 ? 'selected' : ''}>SF19 Cao thủ (2100)</option>
                <option value="16" ${state.drillSkill === 16 ? 'selected' : ''}>SF19 Đại kiện tướng</option>
                <option value="20" ${state.drillSkill === 20 ? 'selected' : ''}>Stockfish 19 Tối đa</option>
              </select>
            </div>
          </div>
        </div>

        <aside class="an-panel">
          <div class="an-header">
            <span>${isEnd ? '👑 Luyện Tàn cuộc' : '⚔️ Luyện Trung cuộc'}</span>
            <span class="diamond-pill">${idx + 1}/${list.length}</span>
          </div>

          <div class="an-engine-bar">
            <span style="font-weight:700;color:var(--gold);">${drill.category} · ${drill.difficulty}</span>
            <span id="dr-sf-depth" style="font-family:Consolas;color:#d6d8dd;font-weight:700;">Stockfish 19</span>
          </div>

          <div class="an-body">
            <div class="review-pad" style="gap:10px;">
              <div class="coach-bubble">
                <div class="coach-ava">${isEnd ? '👑' : '⚔️'}</div>
                <div>
                  <div style="font-weight:800;font-size:14px;color:#fff;">${drill.title}</div>
                  <div style="font-size:12px;color:var(--green);font-weight:700;margin-top:2px;">🎯 Mục tiêu: ${drill.goal}</div>
                  <div style="font-size:12.5px;color:#d4d4d8;margin-top:5px;line-height:1.45;">${drill.keyIdea}</div>
                </div>
              </div>

              <div id="dr-feedback" style="font-size:12.5px;color:#e4e4e7;background:rgba(0,0,0,0.25);padding:8px 10px;border-radius:7px;border:1px solid rgba(255,255,255,0.06);">
                Đến lượt bạn (${userColor === 'w' ? 'Trắng' : 'Đen'}) — hãy thực hiện kế hoạch chống lại <b>Stockfish 19</b>!
              </div>

              <div class="eco-chip-row" id="dr-cat-chips">
                ${categories.map(c => `<button class="eco-chip ${c === activeCat ? 'active' : ''}" data-dcat="${c}">${c}</button>`).join('')}
              </div>

              <div id="dr-list-box" style="display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;"></div>
            </div>
          </div>

          <div class="an-bottom">
            <div style="display:flex;gap:6px;">
              <button class="btn-dark" id="dr-btn-hint" style="flex:1;padding:7px;font-size:12.5px;">💡 Gợi ý SF19</button>
              <button class="btn-dark" id="dr-btn-undo" style="flex:1;padding:7px;font-size:12.5px;">↩ Đi lại</button>
              <button class="btn-dark" id="dr-btn-reset" style="padding:7px 11px;font-size:12.5px;">↺</button>
              <button class="btn-dark" id="dr-btn-next" style="padding:7px 11px;font-size:12.5px;">Bài sau →</button>
            </div>
            <button class="btn-green" id="dr-btn-review" style="width:100%;padding:9px;font-size:13.5px;">⭐ Đánh giá các nước vừa luyện bằng Stockfish 19</button>
          </div>
        </aside>
      </div>
    `;

    const board = new BoardUI.Board(document.getElementById('dr-board'), {
      chess,
      theme: state.theme,
      flipped: userColor === 'b',
      allowedColor: userColor,
      onMove: handleDrillMove,
    });
    state.activeBoard = board;

    function updateDrillEvalBar(scoreCp, mate, wdl) {
      const fill = document.getElementById('dr-eval-fill');
      const topLbl = document.getElementById('dr-eval-top');
      const botLbl = document.getElementById('dr-eval-bot');
      if (!fill) return;
      const wrap = fill.parentElement;
      const pct = SF.evalToWhiteWinPct(scoreCp, mate, wdl);
      const lbl = SF.formatBarEval(scoreCp, mate);
      if (wrap) wrap.style.justifyContent = board.flipped ? 'flex-start' : 'flex-end';
      fill.style.height = pct + '%';
      const wWin = scoreCp >= 0;
      topLbl.style.color = board.flipped ? '#1d1c1a' : '#f0efe9';
      botLbl.style.color = board.flipped ? '#f0efe9' : '#1d1c1a';
      topLbl.textContent = (board.flipped ? wWin : !wWin) ? lbl : '';
      botLbl.textContent = (board.flipped ? !wWin : wWin) ? lbl : '';
      const chip = document.getElementById('dr-eval-chip');
      if (chip) {
        chip.textContent = SF.formatEval(scoreCp, mate);
        chip.className = 'eval-chip ' + (wWin ? 'white' : 'black');
      }
    }

    function runDrillSfEval() {
      SF.startLiveAnalysis(chess.fen(), {
        engineId: state.sfSettings.engineId, depth: 16, maxTimeSec: 4, multiPv: 1,
        onUpdate: (info) => {
          const d = document.getElementById('dr-sf-depth');
          if (d) d.textContent = `depth=${info.depth} | ${info.engineName}`;
          if (info.top) updateDrillEvalBar(info.top.scoreCp, info.top.mate, info.top.wdl);
        },
        onDone: (info) => { if (info.top) updateDrillEvalBar(info.top.scoreCp, info.top.mate, info.top.wdl); }
      });
    }

    function updateDrillCaps() {
      const mat = chess.materialDiff();
      const tc = board.flipped ? 'w' : 'b';
      const bc = board.flipped ? 'b' : 'w';
      document.getElementById('dr-top-cap').innerHTML = renderCapturedHtml(mat.captured[tc]);
      document.getElementById('dr-bot-cap').innerHTML = renderCapturedHtml(mat.captured[bc]);
    }

    function renderDrillList() {
      const box = document.getElementById('dr-list-box');
      const filtered = list.map((d, i) => ({ d, i })).filter(x => activeCat === 'Tất cả' || x.d.category === activeCat);
      box.innerHTML = filtered.map(({ d, i }) => `
        <div class="var-item ${i === idx ? 'active' : ''}" data-di="${i}" style="padding:7px 9px;">
          <div style="display:flex;justify-content:space-between;font-size:12.5px;">
            <b>${d.title}</b>
            <span style="font-size:11px;color:var(--green);">${d.difficulty}</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);">${d.category}</div>
        </div>
      `).join('');
      box.querySelectorAll('[data-di]').forEach(el => {
        el.onclick = () => renderDrillWorkspace(kind, Number(el.dataset.di));
      });
    }

    function checkDrillStatus() {
      const st = chess.status();
      if (st.over) {
        overMsg = st.winner === 'draw' ? `Hòa cờ (${st.reason})!` : `${st.winner === 'w' ? 'Trắng' : 'Đen'} thắng bằng ${st.reason}!`;
        document.getElementById('dr-feedback').innerHTML = `<b style="color:var(--gold);">🏁 ${overMsg}</b> — Bấm <b>⭐ Đánh giá bằng Stockfish 19</b> để chấm từng nước!`;
        board.interactive = false;
        Sound.gameEnd();
        return true;
      }
      return false;
    }

    async function handleDrillMove(mv) {
      thinkSecs.push(Math.max(0.2, Number(((performance.now() - turnStart) / 1000).toFixed(1))));
      turnStart = performance.now();
      playMoveSound(mv);
      updateDrillCaps();
      board.setMoveBadge(mv.uci === drill.keyMove && chess.history.length === 1 ? { sq: mv.to, key: 'brilliant', glyph: '!!', color: '#26c2a3', bg: 'rgba(38,194,163,0.45)' } : null);
      if (checkDrillStatus()) return;

      sfThinking = true;
      document.getElementById('dr-feedback').textContent = `Bạn đi ${mv.san} — Stockfish 19 đang phản công...`;
      const uci = await SF.getOpponentMove(chess.fen(), { engineId: state.sfSettings.engineId, skill: state.drillSkill, movetime: 450 });
      sfThinking = false;
      if (state.route !== kind || !uci || uci === '(none)') return;
      const reply = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (reply) {
        thinkSecs.push(0.5);
        turnStart = performance.now();
        board.lastMove = { from: reply.from, to: reply.to };
        board.setMoveBadge(null);
        board.render();
        playMoveSound(reply);
        updateDrillCaps();
        if (!checkDrillStatus()) {
          document.getElementById('dr-feedback').innerHTML = `Stockfish 19 đáp trả <b>${reply.san}</b> — Đến lượt bạn!`;
          runDrillSfEval();
        }
      }
    }

    document.querySelectorAll('#dr-cat-chips [data-dcat]').forEach(b => {
      b.onclick = () => {
        activeCat = b.dataset.dcat;
        document.querySelectorAll('#dr-cat-chips [data-dcat]').forEach(x => x.classList.toggle('active', x.dataset.dcat === activeCat));
        renderDrillList();
      };
    });
    document.getElementById('dr-skill-sel').onchange = (e) => {
      state.drillSkill = Number(e.target.value);
      localStorage.setItem('cc_drill_skill', String(state.drillSkill));
    };
    document.getElementById('dr-btn-hint').onclick = () => {
      if (chess.history.length === 0 && drill.keyMove) {
        board.setEngineArrow({ from: drill.keyMove.slice(0, 2), to: drill.keyMove.slice(2, 4), color: 'rgba(38,194,163,0.92)' });
        document.getElementById('dr-feedback').innerHTML = `💡 Nước ý tưởng chính: <b style="color:#26c2a3;">${SF.uciPvToSan(chess.fen(), [drill.keyMove], 1)}</b>`;
        return;
      }
      SF.startLiveAnalysis(chess.fen(), {
        engineId: state.sfSettings.engineId, depth: 15, maxTimeSec: 2, multiPv: 1,
        onDone: (res) => {
          if (res.bestmove) {
            board.setEngineArrow({ from: res.bestmove.slice(0, 2), to: res.bestmove.slice(2, 4), color: 'rgba(129,182,76,0.92)' });
            document.getElementById('dr-feedback').innerHTML = `💡 Stockfish 19 gợi ý: <b style="color:var(--green);">${SF.uciPvToSan(chess.fen(), [res.bestmove], 1)}</b> (${res.top ? SF.formatEval(res.top.scoreCp, res.top.mate) : ''})`;
          }
        }
      });
    };
    document.getElementById('dr-btn-undo').onclick = () => {
      if (sfThinking) return;
      if (chess.undo()) thinkSecs.pop();
      if (chess.turn !== userColor && chess.undo()) thinkSecs.pop();
      overMsg = null;
      board.interactive = true;
      board.setMoveBadge(null);
      board.lastMove = chess.history.length ? { from: chess.history.at(-1).move.from, to: chess.history.at(-1).move.to } : null;
      board.render();
      updateDrillCaps();
      runDrillSfEval();
    };
    document.getElementById('dr-btn-reset').onclick = () => renderDrillWorkspace(kind, idx);
    document.getElementById('dr-btn-next').onclick = () => renderDrillWorkspace(kind, (idx + 1) % list.length);
    document.getElementById('dr-btn-review').onclick = () => {
      const mvs = chess.history.map(h => h.move);
      navigate('analysis', {
        game: {
          id: drill.id,
          headers: { White: userColor === 'w' ? 'Bạn' : 'Stockfish 19', Black: userColor === 'b' ? 'Bạn' : 'Stockfish 19', WhiteElo: '—', BlackElo: '3500', FEN: drill.fen },
          tournament: { name: `${isEnd ? 'Tàn cuộc' : 'Trung cuộc'}: ${drill.title}` },
          resultMessage: overMsg || `${mvs.length} nước đã luyện`,
          moves: mvs,
          thinkSecs,
        },
        autoReview: mvs.length > 0,
      });
    };

    renderDrillList();
    updateDrillCaps();
    runDrillSfEval();
  }

  // =========================================================================================
  // MODULE 4A: TÌM VÁN ĐẤU ĐỂ PHÂN TÍCH (KHÔNG HIỆN BÀN CỜ CHO ĐẾN KHI CHỌN VÁN!)
  // =========================================================================================
  function renderAnalysisFinder() {
    document.title = 'Tìm ván đấu & Phân tích - learnchezz';
    // Silently pre-warm Chess.com CEE WASM worker while user searches for a game
    setTimeout(() => { window.CEEClient?.ensureWorker?.().catch(() => {}); }, 600);

    const lastCcUser = localStorage.getItem('cc_last_user') || '';

    root.innerHTML = `
      <div class="finder-shell">
        <div class="finder-card">
          <div class="finder-head">
            <div>
              <h1>🔍 Phân tích &amp; Xem lại ván đấu</h1>
              <p>Tìm tài khoản Chess.com hoặc dán Link / ID ván đấu để phân tích bằng Stockfish 19 + CAPS2.</p>
            </div>
            <span class="diamond-pill" style="position:static;flex-shrink:0;">SF 19</span>
          </div>

          <div class="finder-sec">
            <label class="finder-lbl" for="finder-cc-user" style="color:var(--green);">🔍 Tìm ván đấu từ tài khoản Chess.com</label>
            <div class="finder-row">
              <input id="finder-cc-user" class="finder-input" value="${lastCcUser.replace(/"/g, '&quot;')}" placeholder="Nhập Username Chess.com (vd: hikaru, MagnusCarlsen...)" autocomplete="off" />
              <button class="btn-green" id="finder-btn-user" style="padding:10px 22px;font-size:14px;white-space:nowrap;">Tìm</button>
            </div>
            <div id="finder-user-status" style="font-size:12px;color:var(--text-secondary);"></div>
            <div id="finder-fetched-list" class="finder-list"></div>
          </div>

          <div class="finder-sec">
            <label class="finder-lbl" for="finder-cc-gameid" style="color:#8dc6ff;">🔗 Hoặc dán Link / ID ván đấu Chess.com</label>
            <div class="finder-row">
              <input id="finder-cc-gameid" class="finder-input" placeholder="Dán link chess.com/game/live/... hoặc ID ván..." autocomplete="off" />
              <button class="btn-dark" id="finder-btn-gameid" style="padding:10px 18px;font-size:13.5px;white-space:nowrap;">Xem lại</button>
            </div>
            <div id="finder-gameid-status" style="font-size:12px;"></div>
          </div>

          <div class="finder-foot">
            <button class="btn-dark" id="finder-btn-pgn">📋 Nhập PGN / FEN / TCN</button>
            <button class="btn-dark" id="finder-btn-freeboard">♟️ Bàn cờ phân tích tự do</button>
            <button class="btn-dark" id="finder-btn-opera" style="color:#26c2a3;">!! Thử ván mẫu Opera Game</button>
          </div>
        </div>
      </div>
    `;

    const doFetchUserGames = async () => {
      const u = document.getElementById('finder-cc-user').value.trim();
      const box = document.getElementById('finder-fetched-list');
      const ust = document.getElementById('finder-user-status');
      const btn = document.getElementById('finder-btn-user');
      if (!u) return;
      localStorage.setItem('cc_last_user', u);
      btn.disabled = true;
      const t0 = performance.now();
      ust.innerHTML = '⚡ Đang quét nhanh từ api.chess.com...';
      box.innerHTML = '';
      try {
        const resp = await (await fetch('/api/chesscom-player-games?username=' + encodeURIComponent(u))).json();
        btn.disabled = false;
        if (resp.error) { ust.innerHTML = `<span style="color:var(--danger);">${resp.error}</span>`; return; }
        const games = resp.games || [];
        const sec = ((performance.now() - t0) / 1000).toFixed(2);
        ust.innerHTML = games.length
          ? `⚡ Đã tải <b>${games.length}</b> ván gần nhất của <b>${u}</b> trong <b>${sec}s</b> — bấm vào một ván để mở bàn cờ &amp; xem lại:`
          : `<span style="color:var(--text-muted);">Không có ván công khai (${sec}s).</span>`;
        const uLow = u.toLowerCase();
        box.innerHTML = games.slice(0, 20).map((fg, idx) => {
          const userIsBlack = (fg.black?.username || '').toLowerCase() === uLow;
          const myRes = userIsBlack ? fg.black?.result : fg.white?.result;
          const badgeColor = myRes === 'win' ? '#81b64c' : (['agreed','stalemate','repetition','insufficient','timevsinsufficient','50move'].includes(myRes) ? '#9ca3af' : '#e05a47');
          const badgeTxt = myRes === 'win' ? 'Thắng' : (badgeColor === '#9ca3af' ? 'Hòa' : 'Thua');
          const dt = fg.end_time ? new Date(fg.end_time * 1000).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) : '';
          return `
            <div class="finder-game-row" data-fg-idx="${idx}">
              <div style="min-width:0;flex:1;">
                <div style="font-size:13px;font-weight:800;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                  ${fg.white.username} <span style="color:var(--text-secondary);font-weight:600;">(${fg.white.rating})</span>
                  <span style="color:var(--text-muted);font-weight:600;"> vs </span>
                  ${fg.black.username} <span style="color:var(--text-secondary);font-weight:600;">(${fg.black.rating})</span>
                </div>
                <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">
                  ${(fg.time_class || 'live').toUpperCase()} · ${userIsBlack ? '♚ Cầm Đen' : '♔ Cầm Trắng'}${dt ? ` · ${dt}` : ''}
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">
                <span style="font-size:12px;font-weight:800;color:${badgeColor};">${badgeTxt}</span>
                <span style="font-size:12px;color:var(--green);font-weight:800;">Xem lại →</span>
              </div>
            </div>
          `;
        }).join('');
        box.querySelectorAll('[data-fg-idx]').forEach(el => {
          el.onclick = () => {
            const fg = games[Number(el.dataset.fgIdx)];
            const isBlk = (fg.black?.username || '').toLowerCase() === uLow;
            navigate('analysis', { game: convertArchiveGame(fg), autoReview: true, initialTab: 'review', flipped: isBlk });
          };
        });
      } catch (e) { btn.disabled = false; ust.innerHTML = `<span style="color:var(--danger);">Lỗi: ${e.message}</span>`; }
    };

    const doFetchGameId = async () => {
      const val = document.getElementById('finder-cc-gameid').value.trim();
      const st = document.getElementById('finder-gameid-status');
      const btn = document.getElementById('finder-btn-gameid');
      if (!val) return;
      btn.disabled = true;
      st.innerHTML = '<span style="color:var(--text-secondary);">⚡ Đang tải ván đấu từ Chess.com...</span>';
      try {
        const resp = await (await fetch('/api/chesscom-live-game?id=' + encodeURIComponent(val))).json();
        if (resp.error) { st.innerHTML = `<span style="color:var(--danger);">${resp.error}</span>`; btn.disabled = false; return; }
        navigate('analysis', { game: hydrateLiveGame(resp), autoReview: true, initialTab: 'review' });
      } catch (e) { st.innerHTML = `<span style="color:var(--danger);">Lỗi: ${e.message}</span>`; btn.disabled = false; }
    };

    document.getElementById('finder-btn-user').onclick = doFetchUserGames;
    document.getElementById('finder-cc-user').onkeydown = (e) => { if (e.key === 'Enter') doFetchUserGames(); };
    document.getElementById('finder-btn-gameid').onclick = doFetchGameId;
    document.getElementById('finder-cc-gameid').onkeydown = (e) => { if (e.key === 'Enter') doFetchGameId(); };

    document.getElementById('finder-btn-opera').onclick = () => {
      navigate('analysis', { game: parsePGN(BRILLIANT_DEMO_PGN), autoReview: true, initialTab: 'review' });
    };
    document.getElementById('finder-btn-freeboard').onclick = () => {
      navigate('analysis', {
        game: { id: 'FREE', headers: { White: 'Trắng', Black: 'Đen', WhiteElo: '—', BlackElo: '—', FEN: START_FEN }, moves: [] },
        autoReview: false,
        initialTab: 'analysis',
      });
    };
    document.getElementById('finder-btn-pgn').onclick = () => {
      openModal(`
        <h2>📋 Nhập Ván đấu (Link Chess.com / PGN / FEN / TCN)</h2>
        <textarea id="inp-import-any" rows="7" placeholder="Dán Link Chess.com, PGN, TCN hoặc FEN vào đây..." style="width:100%;padding:10px;border-radius:8px;background:#16181c;color:#fff;border:1px solid var(--border-subtle);font-family:Consolas;font-size:12px;"></textarea>
        <div id="imp-err-msg" style="color:var(--danger);font-size:12px;margin-top:6px;"></div>
        <div style="display:flex;gap:8px;margin-top:10px;">
          <button class="btn-green" id="btn-do-import" style="flex:1;">Phân tích bằng Stockfish 19 + CEE</button>
          <button class="btn-dark" id="btn-imp-cancel">Hủy</button>
        </div>
      `);
      document.getElementById('btn-imp-cancel').onclick = closeModal;
      document.getElementById('btn-do-import').onclick = async () => {
        const val = document.getElementById('inp-import-any').value.trim();
        if (!val) return;
        if (/chess\.com\/.*\/\d{6,}/i.test(val) || /^\d{7,}$/.test(val)) {
          const errEl = document.getElementById('imp-err-msg');
          errEl.textContent = 'Đang tải ván đấu từ Chess.com...';
          try {
            const resp = await (await fetch('/api/chesscom-live-game?id=' + encodeURIComponent(val))).json();
            if (resp.error) { errEl.textContent = resp.error; return; }
            closeModal();
            navigate('analysis', { game: hydrateLiveGame(resp), autoReview: true, initialTab: 'review' });
          } catch (e) { errEl.textContent = e.message; }
          return;
        }
        closeModal();
        if (val.includes('1.') || val.includes('[Event')) navigate('analysis', { game: parsePGN(val), autoReview: true, initialTab: 'review' });
        else if (val.includes('/')) navigate('analysis', { game: { id: 'FEN', headers: { White: 'Trắng', Black: 'Đen', FEN: val }, moves: [] }, initialTab: 'analysis' });
        else navigate('analysis', { game: { id: 'TCN', headers: { White: 'Trắng', Black: 'Đen' }, moves: decodeTCN(val), moveList: val }, autoReview: true, initialTab: 'review' });
      };
    };

    document.getElementById('finder-cc-user')?.focus();
  }

  // =========================================================================================
  // MODULE 4B: PHÂN TÍCH & XEM LẠI VÁN ĐẤU (STOCKFISH 19 + CHESS.COM CEE WASM)
  // =========================================================================================
  function renderAnalysis(game, { autoReview = false, initialTab = 'analysis', flipped = false } = {}) {
    document.title = 'Phân tích Stockfish 19 - learnchezz';
    // Silently pre-warm Chess.com CEE WASM worker in background so Game Review starts with 0ms wait
    setTimeout(() => { window.CEEClient?.ensureWorker?.().catch(() => {}); }, 600);
    const g = game || parsePGN(BRILLIANT_DEMO_PGN);
    const startFen = g.headers?.FEN || START_FEN;
    const positions = [new Chess(startFen)];
    const sanMoves = [];
    const cBuild = new Chess(startFen);
    for (const m of (g.moves || [])) {
      const applied = cBuild.move({ from: m.from, to: m.to, promotion: m.promotion });
      if (!applied) break;
      sanMoves.push(applied);
      positions.push(cBuild.clone());
    }

    const thinkSecs = g.thinkSecs && g.thinkSecs.length
      ? g.thinkSecs
      : sanMoves.map((_, i) => Number((0.9 + ((i * 5 + 3) % 13) * 0.9).toFixed(1)));
    const clocksAfter = g.clocksAfter || [];
    const baseTimeSec = g.baseTimeSec || Number((g.headers?.TimeControl || '').split('+')[0]) || 600;
    const maxThink = Math.max(5, ...thinkSecs);

    let curPly = 0;
    let panelMode = (initialTab === 'review' || autoReview) ? 'review' : 'analysis'; // 'analysis' | 'review'
    let activeTab = initialTab === 'review' ? 'analysis' : initialTab; // 'analysis' | 'games' | 'explorer'
    let reviewSubMode = 'overview'; // 'overview' | 'walkthrough'
    let reviewResult = null;
    let reviewRunning = false;
    let reviewProgress = { done: 0, total: positions.length, engineName: 'Stockfish 19', stage: 'sf19' };
    let retryMode = null;
    let showBestAltMode = false;
    let showLineState = null; // { moves: [...uci], step: 0, baseFen, label }
    // Persistent inline Chess.com variation branches anchored at the ply BEFORE the alternate move
    // Map: anchorPly (number) -> Array<{ moves: Array<{ san, uci, from, to, side, moveNum, fen }> }>
    const savedVariations = new Map();
    let activeVar = null; // null | { anchorPly, branchIdx, step } (step is 1..moves.length)
    let autoPlayTimer = null;
    let expandedPvs = new Set();
    let isFavorited = false;
    let latestLiveInfo = null;
    let lastEvalState = { scoreCp: 0, mate: null, wdl: null };
    let detectedOpening = { c: '—', n: g.tournament?.name || 'Đang nhận diện khai cuộc...' };

    function stopAutoPlay() {
      if (autoPlayTimer) {
        clearInterval(autoPlayTimer);
        autoPlayTimer = null;
      }
      document.querySelectorAll('.cc-btn-play').forEach(btn => {
        btn.classList.remove('playing');
        btn.title = 'Tự động phát (Space)';
        btn.innerHTML = TRANSPORT_SVG.play;
      });
    }
    state.activeAutoPlayStop = stopAutoPlay;

    const TRANSPORT_SVG = {
      first: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="6" x2="7" y2="18"/><polyline points="17 6 11 12 17 18"/></svg>`,
      prev:  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 6 9 12 15 18"/></svg>`,
      play:  `<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6c0 .8.85 1.3 1.54.9l10.6-6.8a1.05 1.05 0 0 0 0-1.8L9.54 4.3A1.05 1.05 0 0 0 8 5.2z"/></svg>`,
      pause: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.4" height="14" rx="1.2"/><rect x="13.6" y="5" width="4.4" height="14" rx="1.2"/></svg>`,
      next:  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>`,
      last:  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 6 13 12 7 18"/><line x1="17" y1="6" x2="17" y2="18"/></svg>`,
    };

    function getNavDisabled() {
      const inVar = isInVariation();
      const br = inVar ? getActiveBranch() : null;
      const atStart = !inVar && curPly <= 0;
      const atEnd = inVar ? (!br || activeVar.step >= br.moves.length) : (curPly >= positions.length - 1);
      return { atStart, atEnd };
    }

    function renderTransportNavHtml(prefix) {
      const { atStart, atEnd } = getNavDisabled();
      const isPlaying = Boolean(autoPlayTimer);
      return `
        <div class="cc-transport-nav">
          <button id="${prefix}-first" title="Nước đầu (Home)" ${atStart ? 'disabled' : ''}>${TRANSPORT_SVG.first}</button>
          <button id="${prefix}-prev" title="Lùi (←)" ${atStart ? 'disabled' : ''}>${TRANSPORT_SVG.prev}</button>
          <button id="${prefix}-play" class="cc-btn-play ${isPlaying ? 'playing' : ''}" title="${isPlaying ? 'Tạm dừng (Space)' : 'Tự động phát (Space)'}" ${atEnd && !isPlaying ? 'disabled' : ''}>${isPlaying ? TRANSPORT_SVG.pause : TRANSPORT_SVG.play}</button>
          <button id="${prefix}-next" title="Tiến (→)" ${atEnd ? 'disabled' : ''}>${TRANSPORT_SVG.next}</button>
          <button id="${prefix}-last" title="Nước cuối (End)" ${atEnd ? 'disabled' : ''}>${TRANSPORT_SVG.last}</button>
        </div>
      `;
    }

    function toggleAutoPlay() {
      if (autoPlayTimer) {
        stopAutoPlay();
        return;
      }
      const { atEnd } = getNavDisabled();
      if (atEnd && !isInVariation() && positions.length > 1) {
        gotoPly(0, { fromAutoPlay: true });
      }
      autoPlayTimer = setInterval(() => {
        if (isInVariation()) {
          const br = getActiveBranch();
          if (br && activeVar.step < br.moves.length) {
            gotoVariation(activeVar.anchorPly, activeVar.branchIdx, activeVar.step + 1, { fromAutoPlay: true });
          } else {
            stopAutoPlay();
          }
        } else if (curPly < positions.length - 1) {
          gotoPly(curPly + 1, { fromAutoPlay: true });
        } else {
          stopAutoPlay();
        }
      }, 900);
      document.querySelectorAll('.cc-btn-play').forEach(btn => {
        btn.classList.add('playing');
        btn.title = 'Tạm dừng (Space)';
        btn.innerHTML = TRANSPORT_SVG.pause;
      });
    }

    function bindTransportNav(prefix) {
      document.getElementById(`${prefix}-first`)?.addEventListener('click', () => { stopAutoPlay(); gotoPly(0); });
      document.getElementById(`${prefix}-prev`)?.addEventListener('click', () => { stopAutoPlay(); stepBackSmart(); });
      document.getElementById(`${prefix}-play`)?.addEventListener('click', toggleAutoPlay);
      document.getElementById(`${prefix}-next`)?.addEventListener('click', () => { stopAutoPlay(); stepForwardSmart(); });
      document.getElementById(`${prefix}-last`)?.addEventListener('click', () => { stopAutoPlay(); gotoPly(positions.length - 1); });
    }

    function getActiveBranch() {
      if (!activeVar) return null;
      const list = savedVariations.get(activeVar.anchorPly);
      if (!list || !list[activeVar.branchIdx]) return null;
      return list[activeVar.branchIdx];
    }

    function getActiveVarMove() {
      const br = getActiveBranch();
      if (!br || !activeVar || activeVar.step < 1) return null;
      return br.moves[activeVar.step - 1] || null;
    }

    function isInVariation() {
      return Boolean(getActiveVarMove());
    }

    function getActiveVariationTrail() {
      const br = getActiveBranch();
      if (!br || !activeVar || activeVar.step < 1) return [];
      return br.moves.slice(0, activeVar.step);
    }

    const varEvalCache = new Map(); // fen -> { bestUci, lines, top, second }
    const varBookCache = new Map(); // fen -> opening | null

    function renderVarCoachSpeechInner(vm) {
      const mr = vm.review;
      const evalTxt = latestLiveInfo?.top
        ? SF.formatEval(latestLiveInfo.top.scoreCp, latestLiveInfo.top.mate)
        : (mr ? mr.evalAfterText : '...');
      const evalCp = latestLiveInfo?.top ? latestLiveInfo.top.scoreCp : (mr ? mr.evalAfterCp : 0);
      if (!mr) {
        return `
          <div class="gr-speech-head" style="color:#4a5568;">
            <span>🔀 Nhánh khác: ${vm.moveNum}${vm.side === 'b' ? '...' : '.'} ${SF.sanToFigurineHtml(vm.san, vm.side)}</span>
            <span class="eval-chip ${evalCp >= 0 ? 'white' : 'black'}" id="gr-var-eval" style="margin-left:auto;border:1px solid rgba(0,0,0,0.18);">${evalTxt}</span>
          </div>
          <div class="gr-speech-sub">Stockfish 19 đang đánh giá nước đi khác này...</div>
        `;
      }
      const headerTxt = `${vm.moveNum}${vm.side === 'b' ? '...' : '.'} ${SF.sanToFigurineHtml(vm.san, vm.side)} là ${mr.cls.label}`;
      return `
        <div class="gr-speech-head" style="color:${mr.cls.color};">
          ${SF.renderClassIconSvg(mr.cls.key, 19)}
          <span>${headerTxt}</span>
          <span class="eval-chip ${evalCp >= 0 ? 'white' : 'black'}" id="gr-var-eval" style="margin-left:auto;border:1px solid rgba(0,0,0,0.18);">${evalTxt}</span>
        </div>
        <div class="gr-speech-sub">${mr.explanation}</div>
        ${mr.bestSan && mr.bestSan !== mr.san && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(mr.cls.key) ? `
          <div style="font-size:11.5px;color:#45753c;font-weight:800;margin-top:2px;">★ Tốt nhất: ${SF.sanToFigurineHtml(mr.bestSan, mr.side)} ${mr.bestPvFig ? `<span style="font-weight:600;color:#555;">(${mr.bestPvFig})</span>` : ''}</div>
        ` : ''}
      `;
    }

    function applyVariationBadgeToBoard(vm) {
      const mr = vm?.review;
      if (mr && state.sfSettings.showBadges) {
        board.setMoveBadge({ sq: vm.to, key: mr.cls.key, glyph: mr.cls.glyph, color: mr.cls.color, bg: mr.cls.bg });
      } else {
        board.setMoveBadge(null);
      }
    }

    function applyVariationUiUpdate(vm) {
      const mr = vm?.review;
      if (!mr) return;
      const chipEl = document.querySelector(`.an-var-chip[data-var-anchor="${vm.anchorPly}"][data-var-bi="${vm.branchIdx}"][data-var-step="${vm.step}"]`);
      if (chipEl) {
        const colStyle = ['brilliant','great','tricky','mistake','blunder','miss','inaccuracy'].includes(mr.cls.key)
          ? `color:${mr.cls.textCol};`
          : '';
        chipEl.innerHTML = `${SF.renderClassIconSvg(mr.cls.key, 17)}<span style="${colStyle}">${SF.sanToFigurineHtml(vm.san, vm.side)}</span>`;
      }
      if (getActiveVarMove() === vm) {
        applyVariationBadgeToBoard(vm);
        const grSp = document.getElementById('gr-coach-speech');
        if (grSp) grSp.innerHTML = renderVarCoachSpeechInner(vm);
        if (panelMode === 'analysis' && activeTab === 'analysis') renderAnalysisSubTab();
      }
    }

    function getKnownBeforeEval(vm) {
      if (varEvalCache.has(vm.prevFen)) return varEvalCache.get(vm.prevFen);
      // Instant 0ms reuse of the exact Stockfish evaluation computed during Game Review!
      if (vm.step === 1 && reviewResult?.rawEvals?.[vm.anchorPly]) {
        const ev = reviewResult.rawEvals[vm.anchorPly];
        varEvalCache.set(vm.prevFen, ev);
        return ev;
      }
      return null;
    }

    function classifyVariationWithEvals(vm, beforeEv, afterEv, openingHit, prevClsKey) {
      try {
        const posBefore = new Chess(vm.prevFen);
        const posAfter = new Chess(vm.fen);
        const mvApplied = posBefore.clone().move({ from: vm.from, to: vm.to, promotion: vm.promotion || undefined });
        if (!mvApplied) return null;
        return SF.classifySingleMove({
          posBefore,
          posAfter,
          mv: mvApplied,
          beforeEv,
          afterEv,
          isBook: Boolean(openingHit),
          opening: openingHit || null,
          plyIndex: vm.plyIndex,
          prevClsKey,
          engineName: 'Stockfish 19',
        });
      } catch (err) {
        console.warn('[Variation classify error]:', err);
        return null;
      }
    }

    function applyLiveEvalToVariation(vm, info) {
      if (!vm || !info || !info.top) return;
      // Wait for at least depth 6 for crisp first badge, then refine at depth 12
      const d = info.depth || 0;
      if (vm.evalStatus === 'book' || (vm.evalDepth && vm.evalDepth >= 12 && d <= vm.evalDepth)) return;
      if (d < 6 && !vm.review) return;

      const afterEv = {
        bestUci: info.top.bestUci || info.top.pv?.[0] || null,
        lines: info.lines || [info.top],
        top: info.top,
        second: info.lines?.[1] || null,
      };
      varEvalCache.set(vm.fen, afterEv);

      const beforeEv = getKnownBeforeEval(vm);
      if (!beforeEv) return; // evaluateVariationMove will fetch prevFen and finalize
      const mr = classifyVariationWithEvals(vm, beforeEv, afterEv, vm.openingHit || null, vm.prevClsKey || null);
      if (!mr) return;
      vm.review = mr;
      vm.evalStatus = 'done';
      vm.evalDepth = d;
      applyVariationUiUpdate(vm);
    }

    async function evaluateVariationMove(vm, prevClsKey = null) {
      if (!vm) return;
      vm.prevClsKey = prevClsKey;
      if (vm.evalStatus === 'pending' || vm.evalStatus === 'done' || vm.evalStatus === 'book') return;
      vm.evalStatus = 'pending';

      const checkEcoBook = async (fen, plyIndex) => {
        if (plyIndex >= 16) return null;
        if (varBookCache.has(fen)) return varBookCache.get(fen);
        try {
          const d = await fetch('/api/eco/lookup?fen=' + encodeURIComponent(fen)).then(r => r.json());
          const found = d?.found || null;
          varBookCache.set(fen, found);
          return found;
        } catch {
          return null;
        }
      };

      try {
        const posAfter = new Chess(vm.fen);
        const stAfter = posAfter.status();

        // 1. Check ECO opening book immediately (< 80ms) so book moves get instant 📖 badge!
        const openingHit = await checkEcoBook(vm.fen, vm.plyIndex);
        vm.openingHit = openingHit;
        if (openingHit) {
          const cachedAfter = varEvalCache.get(vm.fen) || {
            bestUci: null, lines: [],
            top: { scoreCp: Math.round((openingHit.ev || 0) * 100), mate: null, pv: [] },
            second: null,
          };
          const cachedBefore = getKnownBeforeEval(vm) || cachedAfter;
          const mrBook = classifyVariationWithEvals(vm, cachedBefore, cachedAfter, openingHit, prevClsKey);
          if (mrBook) {
            vm.review = mrBook;
            vm.evalStatus = 'book';
            applyVariationUiUpdate(vm);
            return;
          }
        }

        // 2. Get beforeEv (0ms from Game Review rawEvals or cache; fallback to quick eval if needed)
        let beforeEv = getKnownBeforeEval(vm);
        if (!beforeEv) {
          beforeEv = await SF.evalPositionQuick(vm.prevFen, { nodes: 35000, maxMs: 1400, multiPv: 2 });
          varEvalCache.set(vm.prevFen, beforeEv);
        }

        // 3. Handle checkmate / stalemate / draw instantly
        if (stAfter.over) {
          const mateScore = stAfter.winner === 'draw' ? 0 : (stAfter.winner === 'w' ? 30000 : -30000);
          const termEv = {
            bestUci: null, lines: [],
            top: { scoreCp: mateScore, mate: stAfter.winner === 'draw' ? null : 0, wdl: stAfter.winner === 'draw' ? [0,1000,0] : (stAfter.winner === 'w' ? [1000,0,0] : [0,0,1000]), pv: [] },
            second: null,
          };
          varEvalCache.set(vm.fen, termEv);
          const mrTerm = classifyVariationWithEvals(vm, beforeEv, termEv, null, prevClsKey);
          if (mrTerm) { vm.review = mrTerm; vm.evalStatus = 'done'; applyVariationUiUpdate(vm); }
          return;
        }

        // 4. If afterEv is already cached (e.g., from live SF19 or earlier click), classify immediately!
        if (varEvalCache.has(vm.fen)) {
          const mrCached = classifyVariationWithEvals(vm, beforeEv, varEvalCache.get(vm.fen), null, prevClsKey);
          if (mrCached) { vm.review = mrCached; vm.evalStatus = 'done'; applyVariationUiUpdate(vm); return; }
        }

        // 5. Otherwise, if live Stockfish is enabled, let updateLiveEngineUI(info) classify with ZERO CPU contention!
        //    Only spin up quick worker if live Stockfish is OFF or hasn't returned within 2.5s.
        if (!state.sfSettings.enabled || state.sfSettings.engineId === 'off') {
          const afterEv = await SF.evalPositionQuick(vm.fen, { nodes: 35000, maxMs: 1600, multiPv: 2 });
          varEvalCache.set(vm.fen, afterEv);
          const mrQuick = classifyVariationWithEvals(vm, beforeEv, afterEv, null, prevClsKey);
          if (mrQuick) { vm.review = mrQuick; vm.evalStatus = 'done'; applyVariationUiUpdate(vm); }
        } else {
          vm.evalStatus = 'awaiting_live';
          setTimeout(async () => {
            if (vm.evalStatus !== 'awaiting_live') return;
            try {
              const afterEv = varEvalCache.get(vm.fen) || await SF.evalPositionQuick(vm.fen, { nodes: 30000, maxMs: 1500, multiPv: 2 });
              varEvalCache.set(vm.fen, afterEv);
              if (vm.evalStatus === 'awaiting_live') {
                const mrFb = classifyVariationWithEvals(vm, beforeEv, afterEv, null, prevClsKey);
                if (mrFb) { vm.review = mrFb; vm.evalStatus = 'done'; applyVariationUiUpdate(vm); }
              }
            } catch (err) {
              console.warn('[Variation fallback eval error]:', err);
              vm.evalStatus = 'idle';
            }
          }, 2200);
        }
      } catch (err) {
        console.warn('[evaluateVariationMove error]:', err);
        vm.evalStatus = 'idle';
      }
    }

    function addOrAdvanceVariationMove(mv, prevBoardFen) {
      const side = mv.color || (board.chess.turn === 'w' ? 'b' : 'w');
      const prevMoveNum = new Chess(prevBoardFen).fullmove;
      const entry = {
        san: mv.san,
        uci: mv.uci,
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion || '',
        side,
        moveNum: prevMoveNum,
        prevFen: prevBoardFen,
        fen: board.chess.fen(),
        plyIndex: 0,
        anchorPly: curPly,
        branchIdx: 0,
        step: 1,
        evalStatus: 'idle',
        review: null,
      };

      // 1. If already inside a variation branch, append / continue along that branch
      if (isInVariation()) {
        const br = getActiveBranch();
        const prevVm = getActiveVarMove();
        const nextExisting = br.moves[activeVar.step];
        if (nextExisting && nextExisting.uci === entry.uci) {
          activeVar.step++;
          if (!nextExisting.review) evaluateVariationMove(nextExisting, prevVm?.review?.cls?.key || null);
        } else {
          br.moves = br.moves.slice(0, activeVar.step);
          entry.anchorPly = activeVar.anchorPly;
          entry.branchIdx = activeVar.branchIdx;
          entry.step = br.moves.length + 1;
          entry.plyIndex = activeVar.anchorPly + entry.step - 1;
          br.moves.push(entry);
          activeVar.step = br.moves.length;
          evaluateVariationMove(entry, prevVm?.review?.cls?.key || null);
        }
        return true;
      }

      // 2. On main line: if user played the exact actual game move, just step forward!
      if (curPly < sanMoves.length && mv.uci === sanMoves[curPly].uci) {
        gotoPly(curPly + 1);
        return false;
      }

      // 3. Diverged from actual game move -> create or reuse variation anchored at curPly
      const anchorPly = curPly;
      const prevMainClsKey = (reviewResult && anchorPly > 0) ? reviewResult.moves[anchorPly - 1]?.cls?.key : null;
      let list = savedVariations.get(anchorPly);
      if (!list) {
        list = [];
        savedVariations.set(anchorPly, list);
      }
      const existingIdx = list.findIndex(b => b.moves[0]?.uci === entry.uci);
      if (existingIdx !== -1) {
        activeVar = { anchorPly, branchIdx: existingIdx, step: 1 };
        const ex = list[existingIdx].moves[0];
        if (ex && !ex.review) evaluateVariationMove(ex, prevMainClsKey);
      } else {
        entry.anchorPly = anchorPly;
        entry.branchIdx = list.length;
        entry.step = 1;
        entry.plyIndex = anchorPly;
        list.push({ moves: [entry] });
        activeVar = { anchorPly, branchIdx: list.length - 1, step: 1 };
        evaluateVariationMove(entry, prevMainClsKey);
      }
      return true;
    }

    function gotoVariation(anchorPly, branchIdx, step, { fromAutoPlay = false } = {}) {
      if (!fromAutoPlay) stopAutoPlay();
      const list = savedVariations.get(anchorPly);
      const br = list && list[branchIdx];
      if (!br || !br.moves.length) { gotoPly(anchorPly); return; }
      const clampedStep = Math.max(1, Math.min(step, br.moves.length));
      const vm = br.moves[clampedStep - 1];
      const prevClsKey = clampedStep > 1
        ? br.moves[clampedStep - 2]?.review?.cls?.key
        : (reviewResult && anchorPly > 0 ? reviewResult.moves[anchorPly - 1]?.cls?.key : null);
      retryMode = null;
      showLineState = null;
      showBestAltMode = false;
      curPly = anchorPly;
      activeVar = { anchorPly, branchIdx, step: clampedStep };
      board.chess = new Chess(vm.fen);
      board.lastMove = { from: vm.from, to: vm.to };
      board.selectedSq = null;
      board.legalTargets = [];
      applyVariationBadgeToBoard(vm);
      board.setCoachArrows([]);
      board.render();
      updateBoardStrips(board.chess);
      if (panelMode === 'review' && reviewSubMode === 'overview') reviewSubMode = 'walkthrough';
      renderRightPanel();
      triggerLiveStockfish(board.chess.fen());
      if (!vm.review) evaluateVariationMove(vm, prevClsKey);
    }

    function stepBackSmart() {
      if (isInVariation()) {
        if (activeVar.step > 1) gotoVariation(activeVar.anchorPly, activeVar.branchIdx, activeVar.step - 1);
        else gotoPly(activeVar.anchorPly);
      } else {
        gotoPly(curPly - 1);
      }
    }

    function stepForwardSmart() {
      if (isInVariation()) {
        const br = getActiveBranch();
        if (br && activeVar.step < br.moves.length) {
          gotoVariation(activeVar.anchorPly, activeVar.branchIdx, activeVar.step + 1);
        }
      } else {
        gotoPly(curPly + 1);
      }
    }

    const wAvatar = g.headers?.WhiteAvatar || '';
    const bAvatar = g.headers?.BlackAvatar || '';

    function avatarHtml(url, fallbackChar) {
      return url
        ? `<img src="${url}" alt="" onerror="this.remove();" />`
        : fallbackChar;
    }

    root.innerHTML = `
      <div class="play-layout" style="gap:16px;">
        <div class="board-stage">
          <div class="eval-bar-wrap" id="an-eval-bar-wrap" style="width:26px;${state.sfSettings.showEvalBar ? '' : 'display:none;'}">
            <div class="eval-bar-white" id="an-eval-fill" style="height:50%;"></div>
            <div class="eval-bar-label top" id="an-eval-top"></div>
            <div class="eval-bar-label bot" id="an-eval-bot">0.0</div>
          </div>

          <div class="board-column">
            <div class="player-strip">
              <div class="player-info">
                <div class="player-ava" id="an-top-ava">${avatarHtml(bAvatar, '♚')}</div>
                <div>
                  <div class="player-name"><span id="an-top-name">${g.headers?.Black || 'Black'}</span> <span class="player-rating" id="an-top-elo">(${g.headers?.BlackElo || '—'})</span></div>
                  <div class="captured-strip" id="an-top-cap"></div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:3px;">
                <div class="clock-box" id="an-top-clock">${formatClock(baseTimeSec)}</div>
                <button class="board-top-gear" id="btn-board-flip" title="Lật bàn cờ (F)">⇅</button>
                <button class="board-top-gear" id="btn-board-gear" title="Các tùy chỉnh (Stockfish 19 / Giao diện / Bàn cờ)">⚙️</button>
              </div>
            </div>

            <div id="an-board"></div>

            <div class="player-strip">
              <div class="player-info">
                <div class="player-ava" id="an-bot-ava">${avatarHtml(wAvatar, '♔')}</div>
                <div>
                  <div class="player-name"><span id="an-bot-name">${g.headers?.White || 'White'}</span> <span class="player-rating" id="an-bot-elo">(${g.headers?.WhiteElo || '—'})</span></div>
                  <div class="captured-strip" id="an-bot-cap"></div>
                </div>
              </div>
              <div class="clock-box active" id="an-bot-clock">${formatClock(baseTimeSec)}</div>
            </div>
          </div>
        </div>

        <aside class="an-panel" id="an-right-panel"></aside>
      </div>
    `;

    const board = new BoardUI.Board(document.getElementById('an-board'), {
      chess: positions[curPly].clone(),
      theme: state.theme,
      flipped,
      onMove(mv) {
        stopAutoPlay();
        const prevFen = isInVariation() ? getActiveVarMove().fen : positions[curPly].fen();
        playMoveSound(mv);
        if (retryMode) {
          if (mv.uci === retryMode.bestUci) {
            Sound.puzzleOk();
            board.setMoveBadge({ sq: mv.to, key: 'best', glyph: '★', color: '#81b64c', bg: 'rgba(129,182,76,0.45)' });
            board.setCoachArrows([]);
            const msg = `✅ Chính xác! ${mv.san} đúng là nước tốt nhất theo Stockfish 19!`;
            const c = document.getElementById('an-callout-text');
            if (c) c.innerHTML = `<b style="color:#81b64c;">${msg}</b>`;
            const grSp = document.getElementById('gr-coach-speech');
            if (grSp) grSp.innerHTML = `<div class="gr-speech-head" style="color:#45753c;">${SF.renderClassIconSvg('best', 18)} <span>${msg}</span></div>`;
            retryMode = null;
          } else {
            Sound.puzzleWrong();
            const msg = `❌ ${mv.san} chưa phải nước tối ưu — hãy thử tìm nước mạnh hơn (gợi ý: ${retryMode.bestSan})!`;
            const c = document.getElementById('an-callout-text');
            if (c) c.innerHTML = `<b style="color:#e6912c;">${msg}</b>`;
            const grSp = document.getElementById('gr-coach-speech');
            if (grSp) grSp.innerHTML = `<div class="gr-speech-head" style="color:#c96c14;">${SF.renderClassIconSvg('mistake', 18)} <span>${msg}</span></div>`;
            setTimeout(() => { board.chess.undo(); board.render(); }, 480);
          }
          return;
        }
        // Self-analysis / alternate variation branch (indented inline right under the move row!)
        showLineState = null;
        showBestAltMode = false;
        const enteredVar = addOrAdvanceVariationMove(mv, prevFen);
        if (!enteredVar) return;
        if (panelMode === 'review' && reviewSubMode === 'overview') reviewSubMode = 'walkthrough';
        applyVariationBadgeToBoard(getActiveVarMove());
        board.setCoachArrows([]);
        updateBoardStrips(board.chess);
        renderRightPanel();
        triggerLiveStockfish(board.chess.fen());
      }
    });
    state.activeBoard = board;

    function flipBoardAndSync() {
      board.flip();
      updateBoardStrips(board.chess);
      updateEvalBarUI(lastEvalState.scoreCp, lastEvalState.mate, lastEvalState.wdl);
      const mr = (reviewResult && curPly > 0) ? reviewResult.moves[curPly - 1] : null;
      applyReviewBoardMarkings(mr);
    }

    function openSettingsAndSync() {
      openDiamondEngineSettingsModal(() => {
        const eb = document.getElementById('an-eval-bar-wrap');
        if (eb) eb.style.display = state.sfSettings.showEvalBar ? '' : 'none';
        document.getElementById('sf-switch-el')?.classList.toggle('on', state.sfSettings.enabled && state.sfSettings.engineId !== 'off');
        gotoPly(curPly);
      });
    }
    document.getElementById('btn-board-flip').onclick = flipBoardAndSync;
    document.getElementById('btn-board-gear').onclick = openSettingsAndSync;

    function lookupOpeningForGame() {
      if (reviewResult?.deepestOpening?.n) {
        detectedOpening = reviewResult.deepestOpening;
        const opBar = document.getElementById('an-op-name');
        const opEco = document.getElementById('an-op-eco');
        if (opBar) opBar.textContent = detectedOpening.n;
        if (opEco) opEco.textContent = detectedOpening.c || 'ECO';
        return;
      }
      const checkPly = Math.min(curPly > 0 ? curPly : sanMoves.length, 20);
      fetch('/api/eco/lookup?fen=' + encodeURIComponent(positions[checkPly].fen())).then(r => r.json()).then(d => {
        if (d.found) {
          detectedOpening = d.found;
          const opBar = document.getElementById('an-op-name');
          const opEco = document.getElementById('an-op-eco');
          if (opBar) opBar.textContent = d.found.n;
          if (opEco) opEco.textContent = d.found.c;
        }
      }).catch(() => {});
    }

    function updateBoardStrips(chessPos) {
      const mat = chessPos.materialDiff();
      const topIsWhite = board.flipped;
      document.getElementById('an-top-name').textContent = topIsWhite ? (g.headers?.White || 'White') : (g.headers?.Black || 'Black');
      document.getElementById('an-top-elo').textContent = `(${topIsWhite ? (g.headers?.WhiteElo || '—') : (g.headers?.BlackElo || '—')})`;
      document.getElementById('an-bot-name').textContent = topIsWhite ? (g.headers?.Black || 'Black') : (g.headers?.White || 'White');
      document.getElementById('an-bot-elo').textContent = `(${topIsWhite ? (g.headers?.BlackElo || '—') : (g.headers?.WhiteElo || '—')})`;
      document.getElementById('an-top-ava').innerHTML = topIsWhite ? avatarHtml(wAvatar, '♔') : avatarHtml(bAvatar, '♚');
      document.getElementById('an-bot-ava').innerHTML = topIsWhite ? avatarHtml(bAvatar, '♚') : avatarHtml(wAvatar, '♔');

      const tc = topIsWhite ? 'w' : 'b';
      const bc = topIsWhite ? 'b' : 'w';
      document.getElementById('an-top-cap').innerHTML = renderCapturedHtml(mat.captured[tc]) + (tc === 'w' && mat.diff > 0 ? `<span class="mat-diff">+${mat.diff}</span>` : (tc === 'b' && mat.diff < 0 ? `<span class="mat-diff">+${-mat.diff}</span>` : ''));
      document.getElementById('an-bot-cap').innerHTML = renderCapturedHtml(mat.captured[bc]) + (bc === 'w' && mat.diff > 0 ? `<span class="mat-diff">+${mat.diff}</span>` : (bc === 'b' && mat.diff < 0 ? `<span class="mat-diff">+${-mat.diff}</span>` : ''));

      if (curPly === 0) {
        document.getElementById('an-top-clock').textContent = formatClock(baseTimeSec);
        document.getElementById('an-bot-clock').textContent = formatClock(baseTimeSec);
      } else if (clocksAfter.length) {
        let lastW = baseTimeSec, lastB = baseTimeSec;
        for (let i = 0; i < Math.min(curPly, clocksAfter.length); i++) { if (i % 2 === 0) lastW = clocksAfter[i]; else lastB = clocksAfter[i]; }
        const topClk = topIsWhite ? lastW : lastB;
        const botClk = topIsWhite ? lastB : lastW;
        if (topClk !== null) document.getElementById('an-top-clock').textContent = formatClock(topClk);
        if (botClk !== null) document.getElementById('an-bot-clock').textContent = formatClock(botClk);
      }
      const turnIsWhite = chessPos.turn === 'w';
      document.getElementById('an-top-clock').classList.toggle('active', topIsWhite ? turnIsWhite : !turnIsWhite);
      document.getElementById('an-bot-clock').classList.toggle('active', topIsWhite ? !turnIsWhite : turnIsWhite);
    }

    function updateEvalBarUI(scoreCp, mate, wdl) {
      lastEvalState = { scoreCp, mate, wdl };
      const wrap = document.getElementById('an-eval-bar-wrap');
      const fill = document.getElementById('an-eval-fill');
      const topLbl = document.getElementById('an-eval-top');
      const botLbl = document.getElementById('an-eval-bot');
      if (!fill || !wrap) return;
      const pct = SF.evalToWhiteWinPct(scoreCp, mate, wdl);
      const lbl = SF.formatBarEval(scoreCp, mate);
      wrap.style.justifyContent = board.flipped ? 'flex-start' : 'flex-end';
      fill.style.height = pct + '%';
      const whiteWinning = scoreCp >= 0;
      topLbl.style.color = board.flipped ? '#1d1c1a' : '#f0efe9';
      botLbl.style.color = board.flipped ? '#f0efe9' : '#1d1c1a';
      topLbl.textContent = (board.flipped ? whiteWinning : !whiteWinning) ? lbl : '';
      botLbl.textContent = (board.flipped ? !whiteWinning : whiteWinning) ? lbl : '';
    }

    function renderPvLinesHtml(lines) {
      if (!lines || !lines.length) {
        return `<div class="an-pv-row"><span class="eval-chip white">...</span><span class="an-pv-text">Stockfish 19 đang tính nhánh...</span></div>`;
      }
      return lines.map((l, idx) => {
        const exp = expandedPvs.has(idx);
        return `
          <div class="an-pv-row ${exp ? 'expanded' : ''}" data-pv-idx="${idx}" data-pv-uci="${l.bestUci || ''}">
            <span class="eval-chip ${l.scoreCp >= 0 ? 'white' : 'black'}">${SF.formatEval(l.scoreCp, l.mate)}</span>
            <span class="an-pv-text">${l.figPv || l.sanPv || l.pv.join(' ')}</span>
            <button class="an-pv-chev" data-chev-idx="${idx}" title="${exp ? 'Thu gọn' : 'Mở rộng nhánh'}">⌄</button>
          </div>
        `;
      }).join('');
    }

    function bindPvEvents(pvBox) {
      if (!pvBox) return;
      pvBox.querySelectorAll('.an-pv-chev').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const idx = Number(btn.dataset.chevIdx);
          if (expandedPvs.has(idx)) expandedPvs.delete(idx);
          else expandedPvs.add(idx);
          const row = btn.closest('.an-pv-row');
          if (row) row.classList.toggle('expanded', expandedPvs.has(idx));
        };
      });
      pvBox.querySelectorAll('.an-pv-row').forEach(el => {
        el.onclick = () => {
          const u = el.dataset.pvUci;
          if (!u) return;
          const prevFen = board.chess.fen();
          const mv = board.chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
          if (mv) {
            const enteredVar = addOrAdvanceVariationMove(mv, prevFen);
            if (!enteredVar) return;
            board.lastMove = { from: mv.from, to: mv.to };
            applyVariationBadgeToBoard(getActiveVarMove());
            board.setCoachArrows([]);
            board.render();
            playMoveSound(mv);
            updateBoardStrips(board.chess);
            renderRightPanel();
            triggerLiveStockfish(board.chess.fen());
          }
        };
      });
    }

    function renderVariationBar() {
      const slot = document.getElementById('an-var-slot');
      if (!slot) return;
      const trail = getActiveVariationTrail();
      if (!trail.length) { slot.innerHTML = ''; return; }
      const txt = trail.map((m, idx) => `${(idx === 0 || m.side === 'w') ? `${m.moveNum}${m.side === 'b' ? '...' : '.'} ` : ''}${SF.sanToFigurineHtml(m.san, m.side)}`).join(' ');
      slot.innerHTML = `
        <div class="an-var-banner">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🔀 <b>Nhánh thử:</b> ${txt}</span>
          <button id="btn-exit-var">← Về nhánh chính</button>
        </div>
      `;
      document.getElementById('btn-exit-var').onclick = () => gotoPly(activeVar.anchorPly);
    }

    function updateLiveEngineUI(info) {
      latestLiveInfo = info;
      const inVar = isInVariation();
      const readout = document.getElementById('sf-depth-readout');
      if (readout) readout.textContent = `depth=${info.depth} | ${info.engineName}`;
      if (info.top) {
        if (panelMode === 'analysis' || inVar || !reviewResult) {
          updateEvalBarUI(info.top.scoreCp, info.top.mate, info.top.wdl);
        }
        if ((panelMode === 'analysis' || inVar) && state.sfSettings.showBestArrow && info.top.bestUci) {
          board.setEngineArrow({ from: info.top.bestUci.slice(0, 2), to: info.top.bestUci.slice(2, 4), color: 'rgba(129, 182, 76, 0.88)' });
        } else if (panelMode === 'analysis') {
          board.setEngineArrow(null);
        }
      }
      const pvBox = document.getElementById('an-pv-box');
      if (pvBox && info.lines) {
        pvBox.innerHTML = renderPvLinesHtml(info.lines);
        bindPvEvents(pvBox);
      }
      const callEval = document.getElementById('an-callout-eval');
      if (callEval && info.top && (!reviewResult || inVar)) {
        callEval.textContent = SF.formatEval(info.top.scoreCp, info.top.mate);
        callEval.className = 'eval-chip ' + (info.top.scoreCp >= 0 ? 'white' : 'black');
      }
      const grVarEval = document.getElementById('gr-var-eval');
      if (grVarEval && info.top && inVar) {
        grVarEval.textContent = SF.formatEval(info.top.scoreCp, info.top.mate);
        grVarEval.className = 'eval-chip ' + (info.top.scoreCp >= 0 ? 'white' : 'black');
      }
      if (inVar) {
        const activeVm = getActiveVarMove();
        if (activeVm && info.top) applyLiveEvalToVariation(activeVm, info);
      }
    }

    function triggerLiveStockfish(fen) {
      const inVar = isInVariation();
      if (panelMode === 'review' && !inVar) {
        SF.stopLiveAnalysis();
        return;
      }
      if (panelMode === 'analysis' && activeTab === 'games' && !inVar) {
        SF.stopLiveAnalysis();
        return;
      }
      if (!state.sfSettings.enabled || state.sfSettings.engineId === 'off') {
        SF.stopLiveAnalysis();
        board.setEngineArrow(null);
        const r = document.getElementById('sf-depth-readout');
        if (r) r.textContent = 'Tắt máy chơi cờ';
        return;
      }
      SF.startLiveAnalysis(fen, {
        engineId: state.sfSettings.engineId,
        depth: state.sfSettings.cloudMax ? 26 : state.sfSettings.depth,
        maxTimeSec: state.sfSettings.cloudMax ? 0 : state.sfSettings.maxTimeSec,
        multiPv: state.sfSettings.multiPv,
        onStatus: (msg) => { const r = document.getElementById('sf-depth-readout'); if (r) r.textContent = msg; },
        onUpdate: updateLiveEngineUI,
        onDone: updateLiveEngineUI,
      });
    }

    function startFullStockfishReview({ switchToReview = true } = {}) {
      if (!sanMoves.length) return;
      if (switchToReview) {
        panelMode = 'review';
        reviewSubMode = 'overview';
      }
      if (reviewRunning) { renderRightPanel(); return; }
      if (reviewResult) { renderRightPanel(); gotoPly(curPly, { skipPanelRender: true }); return; }

      reviewRunning = true;
      reviewProgress = { done: 0, total: positions.length, engineName: 'Stockfish 19', stage: 'sf19' };
      SF.stopLiveAnalysis();
      renderRightPanel();

      SF.runGameReview(positions, sanMoves, {
        engineId: state.sfSettings.reviewEngine,
        strengthId: state.sfSettings.reviewStrength,
        headers: g.headers,
        startFen,
        userColor: board.flipped ? 'b' : 'w',
        onProgress: (prog) => {
          reviewProgress = prog;
          const fill = document.getElementById('sf-rev-prog-fill');
          const txt = document.getElementById('sf-rev-prog-text');
          const pct = Math.round((prog.done / prog.total) * 100);
          if (fill) fill.style.width = pct + '%';
          if (txt) {
            txt.textContent = prog.stage === 'cee'
              ? '⚡ Chess.com CEE WASM đang tính độ chính xác CAPS2 & phân loại...'
              : prog.stage === 'booting'
                ? `⚡ Đang khởi động ${prog.engineName}...`
                : `⚡ ${prog.engineName}: ${prog.done}/${prog.total} thế cờ (${pct}%)...`;
          }
        },
        onDone: (res) => {
          reviewRunning = false;
          reviewResult = res;
          if (res.deepestOpening?.n) detectedOpening = res.deepestOpening;
          gotoPly(curPly);
        },
      });
    }

    // Authentic Chess.com Eval Graph WITH Colored Classification Dots!
    function buildEvalGraphSvg(res) {
      const evalGraph = res?.evalGraph;
      if (!evalGraph || evalGraph.length < 2) return '';
      const W = 380, H = 80;
      const toX = (i) => (i / (evalGraph.length - 1)) * W;
      const toY = (wp) => H - (Math.max(4, Math.min(96, wp)) / 100) * H;
      const pts = evalGraph.map((wp, i) => `${toX(i).toFixed(1)},${toY(wp).toFixed(1)}`);
      const curX = toX(curPly).toFixed(1);

      // Plot colored classification dots directly along the eval curve (like Chess.com screenshot!)
      let dots = '';
      if (res.moves) {
        for (let i = 0; i < res.moves.length; i++) {
          const m = res.moves[i];
          const k = m.cls.key;
          if (!['brilliant', 'great', 'tricky', 'blunder', 'mistake', 'miss', 'book'].includes(k) && !m.isKeyMoment) continue;
          const plyIdx = i + 1;
          if (plyIdx >= evalGraph.length) continue;
          const cx = toX(plyIdx).toFixed(1);
          const cy = toY(evalGraph[plyIdx]).toFixed(1);
          const rad = (k === 'brilliant' || k === 'great' || k === 'tricky' || k === 'blunder') ? 3.5 : 2.6;
          dots += `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${m.cls.color}" stroke="#1c1b18" stroke-width="0.9"/>`;
        }
      }

      return `
        <svg class="gr-graph-svg" id="eval-graph-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
          <rect x="0" y="0" width="${W}" height="${H}" fill="#44423f"/>
          <polygon points="0,${H} ${pts.join(' ')} ${W},${H}" fill="#ffffff"/>
          <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="rgba(120,120,120,0.45)" stroke-width="1"/>
          <polyline points="${pts.join(' ')}" fill="none" stroke="rgba(0,0,0,0.22)" stroke-width="1.2"/>
          ${dots}
          <line x1="${curX}" y1="0" x2="${curX}" y2="${H}" stroke="#ff9f1c" stroke-width="2"/>
        </svg>
      `;
    }

    function applyReviewBoardMarkings(mr) {
      if (!mr) { board.setCoachArrows([]); return; }
      const arrows = [];
      if (showBestAltMode && mr.bestUci && mr.bestUci.length >= 4) {
        arrows.push({ from: mr.bestUci.slice(0, 2), to: mr.bestUci.slice(2, 4), color: 'rgba(129, 182, 76, 0.92)' });
      } else if (panelMode === 'review') {
        if (mr.markings?.arrows?.length) {
          for (const a of mr.markings.arrows.slice(0, 2)) arrows.push(a);
        } else if (mr.from && mr.to) {
          arrows.push({ from: mr.from, to: mr.to, color: 'rgba(245, 166, 35, 0.88)' });
        }
      }
      board.setCoachArrows(arrows);
    }

    function renderRightPanel() {
      const panel = document.getElementById('an-right-panel');
      if (!panel) return;

      // ==================== PANEL MODE B: AUTHENTIC CHESS.COM "XEM LẠI VÁN ĐẤU" ====================
      if (panelMode === 'review') {
        const soundIco = Sound.isEnabled() ? '🔊' : '🔇';
        const leftActionHtml = reviewSubMode === 'walkthrough'
          ? `<button class="gr-back-summary" id="gr-nav-summary" title="Quay về bảng tổng kết">‹ Tóm tắt</button>`
          : `<button class="gr-icon-btn ${isFavorited ? 'fav-on' : ''}" id="gr-btn-fav" title="Lưu ván đấu yêu thích">${isFavorited ? '♥' : '♡'}</button>`;
        const headerHtml = `
          <div class="gr-header">
            ${leftActionHtml}
            <div class="gr-header-title">${REVIEW_STAR_SVG}<span>Xem lại</span></div>
            <div style="display:flex;align-items:center;gap:2px;">
              <button class="gr-icon-btn" id="gr-btn-flip" title="Lật bàn cờ (F)">⇅</button>
              <button class="gr-icon-btn" id="gr-btn-sound" title="Bật/tắt âm thanh">${soundIco}</button>
              <button class="gr-icon-btn" id="gr-btn-to-analysis" title="Chuyển sang Phân tích tự do (Stockfish 19)">🔍</button>
            </div>
          </div>
        `;

        // Loading progress state
        if (reviewRunning) {
          const pct = Math.round((reviewProgress.done / Math.max(1, reviewProgress.total)) * 100);
          panel.innerHTML = `
            ${headerHtml}
            <div class="gr-coach-row">
              <div class="gr-coach-avatar">${COACH_AVATAR_SVG}</div>
              <div class="gr-speech-bubble">
                <div id="sf-rev-prog-text" style="font-size:13px;color:#1c1b18;">🐟 ${reviewProgress.engineName} đang chấm điểm ván đấu (${pct}%)...</div>
                <div class="sf-progress" style="background:rgba(0,0,0,0.12);"><div class="sf-progress-fill" id="sf-rev-prog-fill" style="width:${pct}%;"></div></div>
              </div>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;color:var(--text-secondary);">
              <div style="font-size:13px;">Đang chạy <b>Stockfish 19</b> + <b>Chess.com Explanation Engine (CAPS2 WASM)</b></div>
              <button class="btn-dark" id="gr-btn-cancel">Hủy đánh giá</button>
            </div>
          `;
          bindReviewHeaderEvents();
          document.getElementById('gr-btn-cancel').onclick = () => {
            SF.cancelGameReview();
            reviewRunning = false;
            panelMode = 'analysis';
            renderRightPanel();
          };
          return;
        }

        // Not run yet
        if (!reviewResult) {
          panel.innerHTML = `
            ${headerHtml}
            <div class="gr-coach-row">
              <div class="gr-coach-avatar">${COACH_AVATAR_SVG}</div>
              <div class="gr-speech-bubble">Sẵn sàng đánh giá toàn bộ ${sanMoves.length} nước đi bằng Stockfish 19 + Chess.com CAPS2!</div>
            </div>
            <div style="flex:1;padding:20px;display:flex;align-items:center;justify-content:center;">
              <button class="btn-green gr-big-green" id="gr-btn-run-now">⭐ Chạy Xem lại ván đấu</button>
            </div>
          `;
          bindReviewHeaderEvents();
          document.getElementById('gr-btn-run-now').onclick = () => startFullStockfishReview({ switchToReview: true });
          return;
        }

        const r = reviewResult;
        const mr = curPly > 0 ? r.moves[curPly - 1] : null;

        // ----- SUB-MODE 1: OVERVIEW (EXACTLY MATCHING CHESS.COM 2026 REVIEW!) -----
        if (reviewSubMode === 'overview') {
          const tallyOrder = ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
          const wName = g.headers?.White || 'White';
          const bName = g.headers?.Black || 'Black';

          panel.innerHTML = `
            ${headerHtml}
            <div class="gr-coach-row">
              <div class="gr-coach-avatar">${COACH_AVATAR_SVG}</div>
              <div class="gr-speech-bubble" id="gr-coach-speech">
                <div>${r.gameSummary || 'Great game! Click Review below to walk through your key moments.'}</div>
              </div>
            </div>

            <div class="gr-graph-wrap" title="Bấm vào biểu đồ để nhảy đến nước đi">${buildEvalGraphSvg(r)}</div>

            <div class="gr-scroll">
              <div class="gr-grid-row" style="padding-bottom:2px;">
                <div></div>
                <div class="gr-player-hdr" title="${wName}">${wName}</div>
                <div></div>
                <div class="gr-player-hdr" title="${bName}">${bName}</div>
              </div>

              <div class="gr-grid-row">
                <div class="gr-lbl">Các kỳ thủ</div>
                <div class="gr-ava-box">${avatarHtml(wAvatar, '♔')}</div>
                <div></div>
                <div class="gr-ava-box">${avatarHtml(bAvatar, '♚')}</div>
              </div>

              <div class="gr-grid-row divider">
                <div class="gr-lbl">Độ chính xác</div>
                <div class="gr-acc-pill white" id="gr-acc-white">${r.wAcc.toFixed(1)}</div>
                <div></div>
                <div class="gr-acc-pill black" id="gr-acc-black">${r.bAcc.toFixed(1)}</div>
              </div>

              <div class="gr-grid-row divider">
                <div class="gr-lbl">Kỹ năng</div>
                <div class="gr-cnt" style="color:${r.wSkills ? '#4eb8ff' : '#777'};">${r.wSkills ? '+' + r.wSkills : '0'}</div>
                <div class="gr-icon-mid">${SKILL_STAR_SVG}</div>
                <div class="gr-cnt" style="color:${r.bSkills ? '#4eb8ff' : '#777'};">${r.bSkills ? '+' + r.bSkills : '0'}</div>
              </div>

              ${tallyOrder.map(k => {
                const m = SF.CLASS_META[k];
                const wc = r.counts.w[k] || 0;
                const bc = r.counts.b[k] || 0;
                return `
                  <div class="gr-grid-row clickable" data-jump-cls="${k}" title="Bấm để nhảy tới nước ${m.short}">
                    <div class="gr-lbl">${m.short}</div>
                    <div class="gr-cnt" style="color:${wc ? m.textCol : '#73767d'};">${wc}</div>
                    <div class="gr-icon-mid">${SF.renderClassIconSvg(k, 21)}</div>
                    <div class="gr-cnt" style="color:${bc ? m.textCol : '#73767d'};">${bc}</div>
                  </div>
                `;
              }).join('')}

              <div class="gr-grid-row divider" style="margin-top:6px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08);">
                <div class="gr-lbl">Đánh giá ván đấu</div>
                <div class="gr-acc-pill white" style="font-size:14.5px;padding:5px 8px;">${r.wElo}</div>
                <div></div>
                <div class="gr-acc-pill black" style="font-size:14.5px;padding:5px 8px;">${r.bElo}</div>
              </div>

              ${[['gp0', 'Khai cuộc'], ['gp1', 'Trung cuộc'], ['gp2', 'Tàn cuộc']].map(([ph, lbl]) => {
                const wp = r.phases?.w?.[ph];
                const bp = r.phases?.b?.[ph];
                if (!wp && !bp) return '';
                return `
                  <div class="gr-grid-row">
                    <div class="gr-lbl">${lbl}</div>
                    <div class="gr-phase-cell">${wp ? `${SF.renderClassIconSvg(wp.cls.key, 18)}<span>${wp.acc}%</span>` : '—'}</div>
                    <div></div>
                    <div class="gr-phase-cell">${bp ? `${SF.renderClassIconSvg(bp.cls.key, 18)}<span>${bp.acc}%</span>` : '—'}</div>
                  </div>
                `;
              }).join('')}

              <div style="text-align:center;font-size:11px;color:var(--text-muted);padding-top:10px;">
                ⚡ ${r.engineName} · ${r.deepestOpening?.n ? `${r.deepestOpening.c || ''} ${r.deepestOpening.n}` : ''}
              </div>
            </div>

            <div class="gr-bottom-cta">
              <button class="btn-green gr-big-green" id="gr-btn-start-walk">Xem lại</button>
            </div>
          `;

          bindReviewHeaderEvents();
          bindEvalGraphClick();
          panel.querySelectorAll('[data-jump-cls]').forEach(row => {
            row.onclick = () => {
              const clsKey = row.dataset.jumpCls;
              const target = r.moves.find(m => m.ply > curPly && m.cls.key === clsKey) || r.moves.find(m => m.cls.key === clsKey);
              if (target) {
                reviewSubMode = 'walkthrough';
                gotoPly(target.ply);
              }
            };
          });
          document.getElementById('gr-btn-start-walk').onclick = () => {
            reviewSubMode = 'walkthrough';
            gotoPly(curPly > 0 ? curPly : 1);
          };
          return;
        }

        // ----- SUB-MODE 2: MOVE-BY-MOVE COACH WALKTHROUGH -----
        const activeVm = getActiveVarMove();
        const canRetry = !activeVm && mr && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(mr.cls.key) && mr.bestUci;
        const primaryShow = !activeVm && (mr?.showMoves?.[0] || (mr?.bestPvSan && mr.bestUci ? { showText: 'Hiển thị nước tốt nhất', moves: [mr.bestUci] } : null));
        const moveHeaderText = mr
          ? `${Math.ceil(mr.ply / 2)}${mr.side === 'w' ? '.' : '...'} ${SF.sanToFigurineHtml(mr.san, mr.side)} là ${mr.cls.label}`
          : 'Bắt đầu xem lại ván đấu';
        const speechBody = showBestAltMode && mr?.bestAltSpeech
          ? mr.bestAltSpeech
          : (mr ? mr.explanation : r.gameSummary);

        panel.innerHTML = `
          ${headerHtml}
          <div class="gr-coach-row">
            <div class="gr-coach-avatar">${COACH_AVATAR_SVG}</div>
            <div class="gr-speech-bubble" id="gr-coach-speech">
              ${activeVm ? renderVarCoachSpeechInner(activeVm) : `
                ${mr ? `
                  <div class="gr-speech-head" style="color:${mr.cls.color};">
                    ${SF.renderClassIconSvg(mr.cls.key, 19)}
                    <span>${moveHeaderText}</span>
                    <span class="eval-chip ${mr.evalAfterCp >= 0 ? 'white' : 'black'}" style="margin-left:auto;border:1px solid rgba(0,0,0,0.18);">${mr.evalAfterText}</span>
                  </div>
                ` : ''}
                <div class="gr-speech-sub">${speechBody}</div>
                ${mr && mr.bestSan && mr.bestSan !== mr.san && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(mr.cls.key) ? `
                  <div style="font-size:11.5px;color:#45753c;font-weight:800;margin-top:2px;">★ Tốt nhất: ${SF.sanToFigurineHtml(mr.bestSan, mr.side)} ${mr.bestPvFig ? `<span style="font-weight:600;color:#555;">(${mr.bestPvFig})</span>` : ''}</div>
                ` : ''}
              `}
            </div>
          </div>

          <div class="gr-graph-wrap" title="Bấm vào biểu đồ để nhảy đến nước đi">${buildEvalGraphSvg(r)}</div>

          ${showLineState ? `
            <div class="an-var-banner" style="margin:0 14px 8px;border-radius:7px;">
              <span>▶ <b>${showLineState.label}</b> (${showLineState.step}/${showLineState.moves.length})</span>
              <div style="display:flex;gap:4px;">
                <button id="btn-sl-step" ${showLineState.step >= showLineState.moves.length ? 'disabled' : ''}>Bước tiếp ▶</button>
                <button id="btn-sl-close">✕ Đóng</button>
              </div>
            </div>
          ` : ''}

          <div class="gr-walk-actions">
            ${activeVm ? `<button class="gr-walk-btn active" id="gr-btn-exit-var">← Quay về ván chính</button>` : ''}
            ${primaryShow ? `<button class="gr-walk-btn ${showLineState ? 'active' : ''}" id="gr-btn-show-moves">▶ ${primaryShow.showText}</button>` : ''}
            ${!activeVm && mr && mr.bestUci && mr.bestSan !== mr.san ? `<button class="gr-walk-btn ${showBestAltMode ? 'active' : ''}" id="gr-btn-show-best">💡 Tốt nhất (${mr.bestSan})</button>` : ''}
            ${canRetry ? `<button class="gr-walk-btn retry" id="gr-btn-retry">🔄 Thử lại</button>` : ''}
          </div>

          <div class="an-ml-table" style="flex:1;overflow-y:auto;border-top:1px solid rgba(255,255,255,0.07);">
            ${buildMoveListRowsHtml()}
          </div>

          <div class="gr-bottom-cta">
            ${renderTransportNavHtml('gr-nav')}
          </div>
        `;

        bindReviewHeaderEvents();
        bindEvalGraphClick();
        bindMoveListClicks(panel);
        bindTransportNav('gr-nav');

        document.getElementById('gr-nav-summary')?.addEventListener('click', () => { stopAutoPlay(); showLineState = null; showBestAltMode = false; activeVar = null; reviewSubMode = 'overview'; renderRightPanel(); });
        document.getElementById('gr-btn-exit-var')?.addEventListener('click', () => gotoPly(activeVar.anchorPly));

        document.getElementById('gr-btn-show-best')?.addEventListener('click', () => {
          showBestAltMode = !showBestAltMode;
          showLineState = null;
          if (showBestAltMode && curPly > 0) {
            board.chess = positions[curPly - 1].clone();
            board.lastMove = curPly > 1 ? { from: sanMoves[curPly - 2].from, to: sanMoves[curPly - 2].to } : null;
            board.setMoveBadge(null);
            board.render();
            applyReviewBoardMarkings(mr);
          } else {
            gotoPly(curPly);
            return;
          }
          renderRightPanel();
        });

        document.getElementById('gr-btn-retry')?.addEventListener('click', () => {
          if (!mr || !mr.bestUci) return;
          retryMode = { targetPly: curPly, bestUci: mr.bestUci, bestSan: mr.bestSan };
          showLineState = null;
          showBestAltMode = false;
          gotoPly(curPly - 1, { keepRetry: true });
          const grSp = document.getElementById('gr-coach-speech');
          if (grSp) grSp.innerHTML = `<div class="gr-speech-head" style="color:#b87400;">🔄 Thử lại nước đi!</div><div class="gr-speech-sub">Bạn đã đi <b>${mr.san}</b>. Hãy đi nước tốt nhất trên bàn cờ!</div>`;
        });

        document.getElementById('gr-btn-show-moves')?.addEventListener('click', () => {
          if (!primaryShow || !mr) return;
          if (showLineState) { showLineState = null; gotoPly(curPly); return; }
          const basePos = positions[Math.max(0, curPly - 1)];
          showLineState = { moves: primaryShow.moves, step: 0, baseFen: basePos.fen(), label: primaryShow.showText };
          stepShowLine();
        });

        document.getElementById('btn-sl-step')?.addEventListener('click', stepShowLine);
        document.getElementById('btn-sl-close')?.addEventListener('click', () => { showLineState = null; gotoPly(curPly); });
        return;
      }

      // ==================== PANEL MODE A: AUTHENTIC CHESS.COM "PHÂN TÍCH" ====================
      panel.innerHTML = `
        <div class="an-header">
          <span>🔍 Phân tích</span>
          <span class="diamond-pill">SF 19</span>
        </div>

        <div class="an-tabs" id="an-tabs">
          <button class="an-tab ${activeTab === 'analysis' ? 'active' : ''}" data-atab="analysis"><span class="ti">🔍</span><span>Phân tích</span></button>
          <button class="an-tab ${activeTab === 'games' ? 'active' : ''}" data-atab="games"><span class="ti">📂</span><span>Các ván đấu</span></button>
          <button class="an-tab ${activeTab === 'explorer' ? 'active' : ''}" data-atab="explorer"><span class="ti">🧭</span><span>Khám phá</span></button>
        </div>

        <div class="an-engine-bar">
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="an-switch-wrap" id="btn-sf-toggle">
              <div class="an-switch ${state.sfSettings.enabled && state.sfSettings.engineId !== 'off' ? 'on' : ''}" id="sf-switch-el"></div>
              <span>Phân tích</span>
            </div>
            <span style="color:var(--text-muted);letter-spacing:2px;font-size:11px;">•••</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span id="sf-depth-readout" style="font-family:Consolas;color:#d6d8dd;font-weight:700;">${latestLiveInfo ? `depth=${latestLiveInfo.depth} | ${latestLiveInfo.engineName}` : `depth=0 | ${(SF.ENGINES[state.sfSettings.engineId] || SF.ENGINES.sf19_lite).shortName}`}</span>
            <button id="btn-sf-settings" title="Các tùy chỉnh Stockfish 19" style="background:transparent;border:none;color:#b9babd;cursor:pointer;font-size:16px;">⚙️</button>
          </div>
        </div>

        <div class="an-body" id="an-tab-content"></div>

        <div class="an-bottom">
          ${renderTransportNavHtml('an')}
          <div class="an-foot-actions">
            <button id="an-btn-new">🔍 Mới</button>
            <button id="an-btn-save">💾 Lưu</button>
            <button id="an-btn-review" class="primary">⭐ Đánh giá</button>
            <button id="an-btn-more">⋯ Khác</button>
          </div>
        </div>
      `;

      panel.querySelectorAll('#an-tabs .an-tab').forEach(btn => {
        btn.onclick = () => {
          stopAutoPlay();
          activeTab = btn.dataset.atab;
          renderAnalysisSubTab();
          if (activeTab !== 'games') triggerLiveStockfish(board.chess.fen());
        };
      });
      document.getElementById('btn-sf-toggle').onclick = () => {
        state.sfSettings.enabled = !state.sfSettings.enabled;
        if (state.sfSettings.enabled && state.sfSettings.engineId === 'off') state.sfSettings.engineId = 'sf19_lite';
        document.getElementById('sf-switch-el').classList.toggle('on', state.sfSettings.enabled && state.sfSettings.engineId !== 'off');
        triggerLiveStockfish(board.chess.fen());
      };
      document.getElementById('btn-sf-settings').onclick = openSettingsAndSync;
      bindTransportNav('an');
      document.getElementById('an-btn-review').onclick = () => startFullStockfishReview({ switchToReview: true });
      document.getElementById('an-btn-new').onclick = openImportModal;
      document.getElementById('an-btn-save').onclick = saveCurrentGame;
      document.getElementById('an-btn-more').onclick = openMoreModal;

      renderAnalysisSubTab();
    }

    function bindReviewHeaderEvents() {
      document.getElementById('gr-btn-fav')?.addEventListener('click', () => {
        isFavorited = !isFavorited;
        if (isFavorited) saveCurrentGame();
        renderRightPanel();
      });
      document.getElementById('gr-btn-flip')?.addEventListener('click', flipBoardAndSync);
      document.getElementById('gr-btn-sound')?.addEventListener('click', () => {
        const next = !Sound.isEnabled();
        Sound.setEnabled(next);
        document.getElementById('btn-sound-quick').textContent = next ? '🔊' : '🔇';
        renderRightPanel();
      });
      document.getElementById('gr-btn-to-analysis')?.addEventListener('click', () => {
        stopAutoPlay();
        showLineState = null;
        showBestAltMode = false;
        panelMode = 'analysis';
        activeTab = 'analysis';
        board.setCoachArrows([]);
        renderRightPanel();
        triggerLiveStockfish(board.chess.fen());
      });
    }

    function bindEvalGraphClick() {
      document.getElementById('eval-graph-svg')?.addEventListener('click', (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const targetPly = Math.round(((e.clientX - rect.left) / rect.width) * (positions.length - 1));
        gotoPly(targetPly);
      });
    }

    function stepShowLine() {
      if (!showLineState) return;
      const tmp = new Chess(showLineState.baseFen);
      const nextStep = Math.min(showLineState.step + 1, showLineState.moves.length);
      let lastMv = null;
      for (let i = 0; i < nextStep; i++) {
        const u = showLineState.moves[i];
        lastMv = tmp.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        if (!lastMv) break;
      }
      showLineState.step = nextStep;
      board.chess = tmp;
      board.lastMove = lastMv ? { from: lastMv.from, to: lastMv.to } : null;
      board.setMoveBadge(null);
      board.setCoachArrows(lastMv ? [{ from: lastMv.from, to: lastMv.to, color: 'rgba(27, 172, 166, 0.9)' }] : []);
      board.render();
      if (lastMv) playMoveSound(lastMv);
      updateBoardStrips(board.chess);
      renderRightPanel();
    }

    function buildVarSubRowsHtml(anchorPly) {
      const branches = savedVariations.get(anchorPly);
      if (!branches || !branches.length) return '';
      return branches.map((br, bi) => {
        const movesHtml = br.moves.map((m, idx) => {
          const isCur = Boolean(activeVar && activeVar.anchorPly === anchorPly && activeVar.branchIdx === bi && activeVar.step === idx + 1);
          const showNum = (idx === 0 || m.side === 'w');
          const numTxt = showNum ? `<span class="an-var-mnum">${m.moveNum}${m.side === 'b' ? '...' : '.'}</span>` : '';
          const vmr = m.review;
          const vColStyle = (vmr && ['brilliant','great','tricky','mistake','blunder','miss','inaccuracy'].includes(vmr.cls.key))
            ? `color:${vmr.cls.textCol};`
            : '';
          const vIcon = vmr ? SF.renderClassIconSvg(vmr.cls.key, 17) : `<span class="an-var-pending-dot" title="Đang đánh giá..."></span>`;
          return `${numTxt}<span class="an-var-chip ${isCur ? 'cur' : ''}" data-var-anchor="${anchorPly}" data-var-bi="${bi}" data-var-step="${idx + 1}">${vIcon}<span style="${vColStyle}">${SF.sanToFigurineHtml(m.san, m.side)}</span></span>`;
        }).join('');
        return `
          <div class="an-var-subrow" data-var-row="${anchorPly}">
            <div class="an-var-tree-line"></div>
            <div class="an-var-moves">${movesHtml}</div>
            <button class="an-var-del" data-var-del-anchor="${anchorPly}" data-var-del-bi="${bi}" title="Xóa nhánh này">×</button>
          </div>
        `;
      }).join('');
    }

    function buildMoveCellHtml(mv, mvReview, plyNum, side) {
      if (!mv) return '<span class="an-ml-move empty"></span>';
      const isCur = !isInVariation() && curPly === plyNum;
      const colStyle = (mvReview && ['brilliant','great','tricky','mistake','blunder','miss','inaccuracy'].includes(mvReview.cls.key))
        ? `color:${mvReview.cls.textCol};`
        : '';
      return `
        <span class="an-ml-move ${isCur ? 'cur' : ''}" data-ply="${plyNum}" style="${mvReview && isCur ? `background:${mvReview.cls.bg};` : ''}">
          ${mvReview ? SF.renderClassIconSvg(mvReview.cls.key, 17) : ''}
          <span style="${colStyle}">${SF.sanToFigurineHtml(mv.san, side)}</span>
        </span>
      `;
    }

    function buildMoveListRowsHtml() {
      if (!sanMoves.length) {
        const freeVar = buildVarSubRowsHtml(0);
        if (freeVar) return freeVar;
        return '<div style="padding:28px;text-align:center;color:var(--text-muted);font-size:13px;">Bàn cờ tự do — đi quân bất kỳ hoặc bấm <b>Mới / Các ván đấu</b> để nhập trận.</div>';
      }
      let rowsHtml = '';
      for (let i = 0; i < sanMoves.length; i += 2) {
        const moveNo = Math.floor(i / 2) + 1;
        const w = sanMoves[i], b = sanMoves[i + 1];
        const wm = reviewResult?.moves[i], bm = reviewResult?.moves[i + 1];
        const wt = thinkSecs[i] ?? 0, bt = thinkSecs[i + 1] ?? 0;
        const wBar = Math.min(40, Math.max(2, Math.round((wt / maxThink) * 40)));
        const bBar = Math.min(40, Math.max(2, Math.round((bt / maxThink) * 40)));
        const wVarsHtml = buildVarSubRowsHtml(i);
        const bVarsHtml = buildVarSubRowsHtml(i + 1);

        if (wVarsHtml) {
          // Match Chess.com split-row layout: "36. ?? ♖xa2   ..." then indented "|  36. [♘f6+]", then continuation "36. ...  <actual black move>"
          rowsHtml += `
            <div class="an-ml-row">
              <span class="an-ml-num">${moveNo}.</span>
              ${buildMoveCellHtml(w, wm, i + 1, 'w')}
              <span class="an-ml-ellipsis">...</span>
              <span class="an-time-col">
                <span class="an-time-item"><span class="an-time-bar" style="width:${wBar}px;"></span><span>${wt.toFixed(1)}s</span></span>
              </span>
            </div>
            ${wVarsHtml}
            ${b ? `
              <div class="an-ml-row">
                <span class="an-ml-num">${moveNo}.</span>
                <span class="an-ml-ellipsis">...</span>
                ${buildMoveCellHtml(b, bm, i + 2, 'b')}
                <span class="an-time-col">
                  <span class="an-time-item"><span class="an-time-bar b" style="width:${bBar}px;"></span><span>${bt.toFixed(1)}s</span></span>
                </span>
              </div>
              ${bVarsHtml}
            ` : ''}
          `;
        } else {
          rowsHtml += `
            <div class="an-ml-row">
              <span class="an-ml-num">${moveNo}.</span>
              ${buildMoveCellHtml(w, wm, i + 1, 'w')}
              ${buildMoveCellHtml(b, bm, i + 2, 'b')}
              <span class="an-time-col">
                <span class="an-time-item"><span class="an-time-bar" style="width:${wBar}px;"></span><span>${wt.toFixed(1)}s</span></span>
                ${b ? `<span class="an-time-item"><span class="an-time-bar b" style="width:${bBar}px;"></span><span>${bt.toFixed(1)}s</span></span>` : ''}
              </span>
            </div>
            ${bVarsHtml}
          `;
        }
      }
      // Variations appended after the very end of the game (anchorPly === sanMoves.length)
      rowsHtml += buildVarSubRowsHtml(sanMoves.length);
      return rowsHtml;
    }

    function bindMoveListClicks(scopeEl) {
      scopeEl.querySelectorAll('.an-ml-move[data-ply]').forEach(el => {
        if (el.dataset.ply) el.onclick = () => gotoPly(Number(el.dataset.ply));
      });
      scopeEl.querySelectorAll('.an-var-chip[data-var-anchor]').forEach(el => {
        el.onclick = () => gotoVariation(Number(el.dataset.varAnchor), Number(el.dataset.varBi), Number(el.dataset.varStep));
      });
      scopeEl.querySelectorAll('.an-var-del[data-var-del-anchor]').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const ap = Number(btn.dataset.varDelAnchor);
          const bi = Number(btn.dataset.varDelBi);
          const list = savedVariations.get(ap);
          if (!list) return;
          list.splice(bi, 1);
          if (!list.length) savedVariations.delete(ap);
          if (activeVar && activeVar.anchorPly === ap) {
            if (activeVar.branchIdx === bi) { gotoPly(ap); return; }
            if (activeVar.branchIdx > bi) activeVar.branchIdx--;
          }
          renderRightPanel();
        };
      });
      const curEl = scopeEl.querySelector('.an-var-chip.cur') || scopeEl.querySelector('.an-ml-move.cur');
      if (curEl) curEl.scrollIntoView({ block: 'nearest' });
    }

    async function renderAnalysisSubTab() {
      const container = document.getElementById('an-tab-content');
      if (!container) return;
      document.querySelectorAll('#an-tabs .an-tab').forEach(b => b.classList.toggle('active', b.dataset.atab === activeTab));

      if (activeTab === 'analysis') {
        const inVar = isInVariation();
        const activeVm = getActiveVarMove();
        const mr = inVar ? activeVm?.review : ((reviewResult && curPly > 0) ? reviewResult.moves[curPly - 1] : null);
        const curEvalTxt = latestLiveInfo?.top ? SF.formatEval(latestLiveInfo.top.scoreCp, latestLiveInfo.top.mate) : (mr ? mr.evalAfterText : '0.00');
        const curEvalWhite = latestLiveInfo?.top ? (latestLiveInfo.top.scoreCp >= 0) : (mr ? mr.evalAfterCp >= 0 : true);

        let calloutHtml = '';
        if (mr) {
          const canRetry = !inVar && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(mr.cls.key) && mr.bestUci;
          calloutHtml = `
            <span class="eval-chip ${curEvalWhite ? 'white' : 'black'}" id="an-callout-eval">${curEvalTxt}</span>
            ${SF.renderClassIconSvg(mr.cls.key, 24)}
            <div style="flex:1;min-width:0;" id="an-callout-text">
              <div style="font-size:13px;font-weight:800;color:${mr.cls.textCol};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${SF.sanToFigurineHtml(mr.san, mr.side)} là ${mr.cls.label}
                ${mr.afterPvFig ? `<span style="font-weight:600;color:#c7cbd1;margin-left:5px;font-size:12px;">${mr.afterPvFig}</span>` : ''}
              </div>
              <div style="font-size:11.5px;color:#b9babd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${mr.explanation}</div>
            </div>
            ${canRetry
              ? `<button id="btn-retry-move" class="btn-dark" style="padding:4px 8px;font-size:11.5px;color:var(--gold);flex-shrink:0;">🔄 Thử lại</button>`
              : `<button id="btn-open-rev-from-callout" class="gr-icon-btn" title="Mở Xem lại ván đấu" style="font-size:15px;">🔍</button>`}
          `;
        } else if (inVar && activeVm) {
          calloutHtml = `
            <span class="eval-chip ${curEvalWhite ? 'white' : 'black'}" id="an-callout-eval">${curEvalTxt}</span>
            <div style="flex:1;font-size:12.5px;color:#d6d8dd;" id="an-callout-text">
              Đang đánh giá nước <b>${activeVm.moveNum}${activeVm.side === 'b' ? '...' : '.'} ${SF.sanToFigurineHtml(activeVm.san, activeVm.side)}</b> bằng Stockfish 19...
            </div>
          `;
        } else {
          calloutHtml = `
            <span class="eval-chip ${curEvalWhite ? 'white' : 'black'}" id="an-callout-eval">${curEvalTxt}</span>
            <div style="flex:1;font-size:12.5px;color:#d6d8dd;" id="an-callout-text">
              ${sanMoves.length ? 'Bấm <b>⭐ Đánh giá</b> để Stockfish 19 + Chess.com CEE chấm chính xác!' : 'Đi quân trên bàn cờ để Stockfish 19 phân tích.'}
            </div>
            ${sanMoves.length ? `<button id="btn-quick-sf-review" class="btn-green" style="padding:5px 10px;font-size:12px;">⭐ Đánh giá</button>` : ''}
          `;
        }

        container.innerHTML = `
          <div class="an-callout">${calloutHtml}</div>
          <div id="an-var-slot"></div>
          <div class="an-pv-list" id="an-pv-box">${renderPvLinesHtml(latestLiveInfo?.lines)}</div>
          <div class="an-opening-strip">
            <span id="an-op-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${detectedOpening.n}</span>
            <span id="an-op-eco" style="font-family:Consolas;color:var(--green);font-weight:800;white-space:nowrap;">📖 ${detectedOpening.c || 'ECO'}</span>
          </div>
          <div class="an-ml-table" style="flex:1;overflow-y:auto;">${buildMoveListRowsHtml()}</div>
        `;

        renderVariationBar();
        bindPvEvents(document.getElementById('an-pv-box'));
        bindMoveListClicks(container);
        document.getElementById('btn-quick-sf-review')?.addEventListener('click', () => startFullStockfishReview({ switchToReview: true }));
        document.getElementById('btn-open-rev-from-callout')?.addEventListener('click', () => { panelMode = 'review'; reviewSubMode = 'walkthrough'; renderRightPanel(); });
        document.getElementById('btn-retry-move')?.addEventListener('click', () => {
          if (!mr || !mr.bestUci) return;
          retryMode = { targetPly: curPly, bestUci: mr.bestUci, bestSan: mr.bestSan };
          gotoPly(curPly - 1, { keepRetry: true });
          const txt = document.getElementById('an-callout-text');
          if (txt) txt.innerHTML = `<b style="color:var(--gold);">🔄 Thử lại:</b> Bạn đã đi <b>${mr.san}</b>. Tìm nước tốt nhất của Stockfish 19!`;
        });

      } else if (activeTab === 'games') {
        const lastCcUser = localStorage.getItem('cc_last_user') || '';
        container.innerHTML = `
          <div class="review-pad" style="gap:10px;">
            <div style="font-size:12.5px;font-weight:800;color:var(--green);">🔍 Tìm ván đấu từ tài khoản Chess.com</div>
            <div style="display:flex;gap:6px;">
              <input id="inp-cc-user" value="${lastCcUser.replace(/"/g, '&quot;')}" placeholder="Nhập Username Chess.com (vd: Hikaru, MagnusCarlsen...)" style="flex:1;padding:8px 10px;border-radius:6px;border:1px solid var(--border-subtle);background:#141619;color:#fff;font-size:12.5px;" />
              <button class="btn-green" id="btn-fetch-cc-user" style="padding:8px 14px;font-size:12.5px;white-space:nowrap;">Tìm</button>
            </div>
            <div id="cc-user-status" style="font-size:11.5px;color:var(--text-secondary);"></div>
            <div id="cc-fetched-list" style="display:flex;flex-direction:column;gap:6px;max-height:220px;overflow-y:auto;"></div>

            <div style="font-size:12.5px;font-weight:800;color:#9cc9ff;">🔗 Hoặc dán Link / ID ván đấu Chess.com</div>
            <div style="display:flex;gap:6px;">
              <input id="inp-cc-gameid" placeholder="Dán link chess.com/game/live/... hoặc ID ván..." style="flex:1;padding:7px 10px;border-radius:6px;border:1px solid var(--border-subtle);background:#141619;color:#fff;font-size:12.5px;" />
              <button class="btn-dark" id="btn-fetch-cc-game" style="padding:7px 12px;font-size:12.5px;white-space:nowrap;">Xem lại</button>
            </div>
            <div id="cc-gameid-status" style="font-size:12px;"></div>

            <div style="font-size:12.5px;font-weight:800;color:var(--gold);margin-top:2px;">⚡ Ván mẫu nổi tiếng</div>
            <button class="btn-dark" id="btn-games-opera" style="justify-content:flex-start;color:#26c2a3;font-size:12.5px;">!! Opera Game — Paul Morphy (3 nước Thiên tài)</button>
            <div style="display:flex;flex-direction:column;gap:6px;max-height:180px;overflow-y:auto;">
              ${state.magnusGames.slice(-8).reverse().map((mg, i) => `
                <div class="var-item" data-mg-idx="${state.magnusGames.length - 1 - i}" style="padding:7px 10px;">
                  <b style="font-size:12px;">${mg.white.username} (${mg.white.rating}) vs ${mg.black.username} (${mg.black.rating})</b>
                  <div style="font-size:11px;color:var(--text-muted);">${mg.time_class.toUpperCase()} · ${mg.tcn ? mg.tcn.length / 2 : 0} plies</div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
        document.getElementById('btn-games-opera').onclick = () => navigate('analysis', { game: parsePGN(BRILLIANT_DEMO_PGN), autoReview: true, initialTab: 'review' });
        const doFetchGameId = async () => {
          const val = document.getElementById('inp-cc-gameid').value.trim();
          const st = document.getElementById('cc-gameid-status');
          const btn = document.getElementById('btn-fetch-cc-game');
          if (!val) return;
          btn.disabled = true;
          st.innerHTML = '<span style="color:var(--text-secondary);">⚡ Đang tải ván đấu từ Chess.com...</span>';
          try {
            const resp = await (await fetch('/api/chesscom-live-game?id=' + encodeURIComponent(val))).json();
            if (resp.error) { st.innerHTML = `<span style="color:var(--danger);">${resp.error}</span>`; btn.disabled = false; return; }
            navigate('analysis', { game: hydrateLiveGame(resp), autoReview: true, initialTab: 'review' });
          } catch (e) { st.innerHTML = `<span style="color:var(--danger);">Lỗi: ${e.message}</span>`; btn.disabled = false; }
        };
        document.getElementById('btn-fetch-cc-game').onclick = doFetchGameId;
        document.getElementById('inp-cc-gameid').onkeydown = (e) => { if (e.key === 'Enter') doFetchGameId(); };

        const doFetchUserGames = async () => {
          const u = document.getElementById('inp-cc-user').value.trim();
          const box = document.getElementById('cc-fetched-list');
          const ust = document.getElementById('cc-user-status');
          const btn = document.getElementById('btn-fetch-cc-user');
          if (!u) return;
          localStorage.setItem('cc_last_user', u);
          btn.disabled = true;
          const t0 = performance.now();
          ust.innerHTML = '⚡ Đang quét nhanh từ api.chess.com...';
          box.innerHTML = '';
          try {
            const resp = await (await fetch('/api/chesscom-player-games?username=' + encodeURIComponent(u))).json();
            btn.disabled = false;
            if (resp.error) { ust.innerHTML = `<span style="color:var(--danger);">${resp.error}</span>`; return; }
            const games = resp.games || [];
            const sec = ((performance.now() - t0) / 1000).toFixed(2);
            ust.innerHTML = games.length
              ? `⚡ Đã tải <b>${games.length}</b> ván gần nhất của <b>${u}</b> trong <b>${sec}s</b>`
              : `<span style="color:var(--text-muted);">Không có ván công khai (${sec}s).</span>`;
            const uLow = u.toLowerCase();
            box.innerHTML = games.slice(0, 20).map((fg, idx) => {
              const userIsBlack = (fg.black?.username || '').toLowerCase() === uLow;
              const myRes = userIsBlack ? fg.black?.result : fg.white?.result;
              const badgeColor = myRes === 'win' ? '#81b64c' : (['agreed','stalemate','repetition','insufficient','timevsinsufficient','50move'].includes(myRes) ? '#9ca3af' : '#e05a47');
              const badgeTxt = myRes === 'win' ? 'Thắng' : (badgeColor === '#9ca3af' ? 'Hòa' : 'Thua');
              const dt = fg.end_time ? new Date(fg.end_time * 1000).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) : '';
              return `
                <div class="var-item" data-fg-idx="${idx}" style="padding:7px 10px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <b style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${fg.white.username} (${fg.white.rating}) vs ${fg.black.username} (${fg.black.rating})</b>
                    <span style="font-size:10.5px;font-weight:800;color:${badgeColor};white-space:nowrap;">${badgeTxt}</span>
                  </div>
                  <div style="font-size:11px;color:var(--text-muted);">${(fg.time_class || 'live').toUpperCase()} · ${userIsBlack ? '♚ Đen' : '♔ Trắng'}${dt ? ` · ${dt}` : ''}</div>
                </div>
              `;
            }).join('');
            box.querySelectorAll('[data-fg-idx]').forEach(el => {
              el.onclick = () => {
                const fg = games[Number(el.dataset.fgIdx)];
                const isBlk = (fg.black?.username || '').toLowerCase() === uLow;
                navigate('analysis', { game: convertArchiveGame(fg), autoReview: true, initialTab: 'review', flipped: isBlk });
              };
            });
          } catch (e) { btn.disabled = false; ust.innerHTML = `<span style="color:var(--danger);">Lỗi: ${e.message}</span>`; }
        };
        document.getElementById('btn-fetch-cc-user').onclick = doFetchUserGames;
        document.getElementById('inp-cc-user').onkeydown = (e) => { if (e.key === 'Enter') doFetchUserGames(); };
        container.querySelectorAll('[data-mg-idx]').forEach(el => {
          el.onclick = () => navigate('analysis', { game: convertArchiveGame(state.magnusGames[Number(el.dataset.mgIdx)]), autoReview: true, initialTab: 'review' });
        });

      } else if (activeTab === 'explorer') {
        const curMl = sanMoves.slice(0, curPly).map(m => m.uci).join(' ');
        const treeData = await (await fetch('/api/eco/tree?ml=' + encodeURIComponent(curMl))).json();
        const cPos = positions[curPly];
        container.innerHTML = `
          <div class="review-pad" style="gap:8px;">
            <div class="coach-bubble"><div class="coach-ava">🧭</div>
              <div>
                <div style="font-size:11px;color:var(--green);font-weight:800;">KHÁM PHÁ 61.195 BIẾN THỂ CHESS.COM</div>
                <div style="font-weight:800;font-size:13.5px;">${treeData.current?.n || detectedOpening.n} (${treeData.current?.c || detectedOpening.c})</div>
              </div>
            </div>
            ${treeData.children.length ? treeData.children.slice(0, 15).map((ch, idx) => {
              const tmp = cPos.clone();
              const mv = tmp.move({ from: ch.uci.slice(0, 2), to: ch.uci.slice(2, 4), promotion: ch.uci[4] });
              return `
                <div class="var-item" data-ex-i="${idx}">
                  <div style="display:flex;justify-content:space-between;gap:6px;">
                    <b style="color:var(--green);min-width:44px;">${mv ? SF.sanToFigurineHtml(mv.san, cPos.turn) : ch.uci}</b>
                    <span style="flex:1;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${ch.exact.n}</span>
                    <span style="font-size:11px;color:var(--text-muted);">${ch.variationsCount}</span>
                  </div>
                  ${renderWdlBar(ch.exact.wl)}
                </div>
              `;
            }).join('') : '<div style="font-size:12.5px;color:var(--text-muted);">Đã ra khỏi sách lý thuyết 61.195 biến thể — xem phân tích Stockfish 19 ở tab Phân tích!</div>'}
          </div>
        `;
        container.querySelectorAll('[data-ex-i]').forEach(el => {
          el.onclick = () => {
            const ch = treeData.children[Number(el.dataset.exI)];
            const prevFen = board.chess.fen();
            const mv = board.chess.move({ from: ch.uci.slice(0, 2), to: ch.uci.slice(2, 4), promotion: ch.uci[4] });
            if (mv) {
              const enteredVar = addOrAdvanceVariationMove(mv, prevFen);
              if (!enteredVar) return;
              board.lastMove = { from: mv.from, to: mv.to };
              applyVariationBadgeToBoard(getActiveVarMove());
              board.setCoachArrows([]);
              board.render();
              playMoveSound(mv);
              updateBoardStrips(board.chess);
              triggerLiveStockfish(board.chess.fen());
            }
          };
        });
      }
    }

    function openImportModal() {
      openModal(`
        <h2>🔍 Nhập Ván đấu (Link Chess.com / PGN / FEN / TCN)</h2>
        <textarea id="inp-import-any" rows="7" placeholder="Dán Link Chess.com (vd: https://www.chess.com/game/live/1234567890), PGN, TCN hoặc FEN vào đây..." style="width:100%;padding:10px;border-radius:8px;background:#16181c;color:#fff;border:1px solid var(--border-subtle);font-family:Consolas;font-size:12px;"></textarea>
        <div id="imp-err-msg" style="color:var(--danger);font-size:12px;margin-top:6px;"></div>
        <div style="display:flex;gap:8px;margin-top:10px;">
          <button class="btn-green" id="btn-do-import" style="flex:1;">Phân tích bằng Stockfish 19 + CEE</button>
          <button class="btn-dark" id="btn-imp-cancel">Hủy</button>
        </div>
      `);
      document.getElementById('btn-imp-cancel').onclick = closeModal;
      document.getElementById('btn-do-import').onclick = async () => {
        const val = document.getElementById('inp-import-any').value.trim();
        if (!val) return;
        // Support Chess.com game URL or numeric live game ID!
        if (/chess\.com\/.*\/\d{6,}/i.test(val) || /^\d{7,}$/.test(val)) {
          const errEl = document.getElementById('imp-err-msg');
          errEl.textContent = 'Đang tải ván đấu từ Chess.com...';
          try {
            const resp = await (await fetch('/api/chesscom-live-game?id=' + encodeURIComponent(val))).json();
            if (resp.error) { errEl.textContent = resp.error; return; }
            closeModal();
            navigate('analysis', { game: hydrateLiveGame(resp), autoReview: true, initialTab: 'review' });
          } catch (e) { errEl.textContent = e.message; }
          return;
        }
        closeModal();
        if (val.includes('1.') || val.includes('[Event')) navigate('analysis', { game: parsePGN(val), autoReview: true, initialTab: 'review' });
        else if (val.includes('/')) navigate('analysis', { game: { id: 'FEN', headers: { White: 'Trắng', Black: 'Đen', FEN: val }, moves: [] } });
        else navigate('analysis', { game: { id: 'TCN', headers: { White: 'Trắng', Black: 'Đen' }, moves: decodeTCN(val), moveList: val }, autoReview: true, initialTab: 'review' });
      };
    }

    async function saveCurrentGame() {
      await fetch('/api/saved-games', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: g.id, headers: g.headers, moveList: g.moveList }) });
      const b = document.getElementById('an-btn-save');
      if (b) {
        b.textContent = '✅ Đã lưu';
        setTimeout(() => { if (document.getElementById('an-btn-save')) document.getElementById('an-btn-save').textContent = '💾 Lưu'; }, 1400);
      }
    }

    function openMoreModal() {
      openModal(`
        <h2>⋯ Thao tác &amp; Xuất dữ liệu</h2>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button class="btn-dark" id="m-flip">⇅ Lật bàn cờ</button>
          <button class="btn-dark" id="m-copy-fen">📋 Chép FEN hiện tại</button>
          <button class="btn-dark" id="m-copy-tcn">📋 Chép TCN Chess.com</button>
          <button class="btn-dark" id="m-close">Đóng</button>
        </div>
      `);
      document.getElementById('m-flip').onclick = () => { flipBoardAndSync(); closeModal(); };
      document.getElementById('m-copy-fen').onclick = () => { navigator.clipboard?.writeText(board.chess.fen()); closeModal(); };
      document.getElementById('m-copy-tcn').onclick = () => { navigator.clipboard?.writeText(g.moveList || ''); closeModal(); };
      document.getElementById('m-close').onclick = closeModal;
    }

    function gotoPly(p, { skipPanelRender = false, keepRetry = false, fromAutoPlay = false } = {}) {
      if (!fromAutoPlay) stopAutoPlay();
      if (!keepRetry) retryMode = null;
      showLineState = null;
      showBestAltMode = false;
      activeVar = null;
      curPly = Math.max(0, Math.min(p, positions.length - 1));
      board.chess = positions[curPly].clone();
      board.lastMove = curPly > 0 ? { from: sanMoves[curPly - 1].from, to: sanMoves[curPly - 1].to } : null;
      board.selectedSq = null;
      board.legalTargets = [];

      const mr = (reviewResult && curPly > 0 && state.sfSettings.showBadges) ? reviewResult.moves[curPly - 1] : null;
      board.setMoveBadge(mr ? { sq: mr.to, key: mr.cls.key, glyph: mr.cls.glyph, color: mr.cls.color, bg: mr.cls.bg } : null);
      applyReviewBoardMarkings(mr);
      if (mr) updateEvalBarUI(mr.evalAfterCp, mr.evalAfterMate, null);
      else if (curPly === 0) updateEvalBarUI(0, null, null);

      board.render();
      updateBoardStrips(board.chess);
      lookupOpeningForGame();
      if (!skipPanelRender) renderRightPanel();
      triggerLiveStockfish(board.chess.fen());
    }

    state.activeKeyHandler = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); stopAutoPlay(); stepBackSmart(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stopAutoPlay(); stepForwardSmart(); }
      else if (e.key === ' ') { e.preventDefault(); toggleAutoPlay(); }
      else if (e.key === 'Home' || e.key === 'ArrowUp') { e.preventDefault(); stopAutoPlay(); gotoPly(0); }
      else if (e.key === 'End' || e.key === 'ArrowDown') { e.preventDefault(); stopAutoPlay(); gotoPly(positions.length - 1); }
      else if (e.key.toLowerCase() === 'f') { flipBoardAndSync(); }
    };
    window.addEventListener('keydown', state.activeKeyHandler);

    gotoPly(curPly);
    if (autoReview && sanMoves.length > 0) startFullStockfishReview({ switchToReview: panelMode === 'review' });
  }

  // ==================== EXACT CHESS.COM "CÁC TÙY CHỈNH" 3-TAB DIAMOND MODAL (STOCKFISH 19 ONLY) ====================
  function openDiamondEngineSettingsModal(onChanged = () => {}, initialSubTab = 'engine') {
    let sub = initialSubTab;
    modalBox.classList.add('cc-settings-modal');

    function renderModal() {
      const s = state.sfSettings;
      let bodyHtml = '';
      if (sub === 'engine') {
        bodyHtml = `
          <div class="cc-set-sec">XEM LẠI VÁN ĐẤU</div>
          <div class="cc-set-blue-bar diamond">⚡ Stockfish 19 — Bộ máy đánh giá &amp; phân tích mạnh nhất</div>

          <div class="cc-set-row">
            <label for="sel-rev-eng">Máy chơi cờ</label>
            <select id="sel-rev-eng" class="cc-set-select">
              <option value="sf19_full" ${s.reviewEngine === 'sf19_full' ? 'selected' : ''}>Stockfish 19 Full (95MB · Đa luồng — Mạnh nhất)</option>
              <option value="sf19_lite" ${s.reviewEngine === 'sf19_lite' ? 'selected' : ''}>Stockfish 19 Lite (1.6MB — Tiết kiệm RAM)</option>
            </select>
          </div>

          <div class="cc-set-row">
            <label for="sel-rev-str">Sức cờ</label>
            <select id="sel-rev-str" class="cc-set-select">
              ${Object.values(SF.REVIEW_STRENGTHS).map(st => `<option value="${st.id}" ${s.reviewStrength === st.id ? 'selected' : ''}>${st.label}</option>`).join('')}
            </select>
          </div>

          <div class="cc-set-sec" style="margin-top:14px;">PHÂN TÍCH</div>

          <div class="cc-set-row">
            <label for="sel-an-eng">Máy chơi cờ</label>
            <select id="sel-an-eng" class="cc-set-select">
              ${Object.values(SF.ENGINES).map(en => `<option value="${en.id}" ${s.engineId === en.id ? 'selected' : ''}>${en.label}</option>`).join('')}
            </select>
          </div>

          <div class="cc-set-row">
            <label for="sel-an-time">Thời gian tối đa</label>
            <select id="sel-an-time" class="cc-set-select">
              <option value="2" ${s.maxTimeSec === 2 ? 'selected' : ''}>2 giây</option>
              <option value="5" ${s.maxTimeSec === 5 ? 'selected' : ''}>5 giây</option>
              <option value="10" ${s.maxTimeSec === 10 ? 'selected' : ''}>10 giây</option>
              <option value="20" ${s.maxTimeSec === 20 ? 'selected' : ''}>20 giây</option>
              <option value="0" ${s.maxTimeSec === 0 ? 'selected' : ''}>Không giới hạn</option>
            </select>
          </div>

          <div class="cc-set-row">
            <label for="sel-an-lines">Số hàng</label>
            <select id="sel-an-lines" class="cc-set-select">
              ${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${s.multiPv === n ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
          </div>

          <div class="cc-set-sec" style="margin-top:14px;">PHÂN TÍCH CHUYÊN SÂU</div>
          <div class="cc-set-blue-bar diamond">⚡ Phân tích sâu tối đa (Stockfish 19 Full 95MB Đa luồng · Depth 26)</div>
          <div class="cc-set-row">
            <label for="chk-cloud-max">Chế độ tối đa (Depth 26)</label>
            <div style="display:flex;align-items:center;gap:10px;">
              <input type="checkbox" id="chk-cloud-max" ${s.cloudMax ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--green);cursor:pointer;" />
              <span style="font-size:12px;color:var(--text-secondary);">${s.cloudMax ? 'Đang bật (Depth 26)' : 'Tắt (dùng thời gian tối đa)'}</span>
            </div>
          </div>
        `;
      } else if (sub === 'ui') {
        bodyHtml = `
          <div class="cc-set-sec">GIAO DIỆN PHÂN TÍCH</div>
          <div class="cc-set-row"><label>Thanh đánh giá (Eval Bar)</label><input type="checkbox" id="chk-ui-eval" ${s.showEvalBar ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--green);" /></div>
          <div class="cc-set-row"><label>Mũi tên nước tốt nhất</label><input type="checkbox" id="chk-ui-arrow" ${s.showBestArrow ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--green);" /></div>
          <div class="cc-set-row"><label>Huy hiệu trên bàn cờ (!! / ??)</label><input type="checkbox" id="chk-ui-badge" ${s.showBadges ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--green);" /></div>
          <div class="cc-set-row"><label>Âm thanh quân cờ</label><input type="checkbox" id="chk-ui-sound" ${Sound.isEnabled() ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--green);" /></div>
        `;
      } else {
        bodyHtml = `
          <div class="cc-set-sec">MÀU BÀN CỜ</div>
          <div style="padding:6px 18px;">
            <div class="theme-swatches">
              ${Object.entries(BoardUI.THEMES).map(([k, t]) => `
                <button class="theme-swatch ${state.theme === k ? 'active' : ''}" data-tk="${k}">
                  <div class="sw-pair"><span style="background:${t.light};"></span><span style="background:${t.dark};"></span></div>
                  <span>${t.name}</span>
                </button>
              `).join('')}
            </div>
          </div>
        `;
      }

      modalBox.innerHTML = `
        <div class="cc-set-head"><span>Các tùy chỉnh</span><button class="cc-set-close" id="btn-close-cc-set">✕</button></div>
        <div class="cc-set-tabs">
          <button class="cc-set-tab ${sub === 'engine' ? 'active' : ''}" data-sub="engine"><span class="sti">🖥️</span><span>Bộ máy</span></button>
          <button class="cc-set-tab ${sub === 'ui' ? 'active' : ''}" data-sub="ui"><span class="sti">🗖</span><span>Giao diện</span></button>
          <button class="cc-set-tab ${sub === 'board' ? 'active' : ''}" data-sub="board"><span class="sti">♟️</span><span>Bàn cờ</span></button>
        </div>
        <div class="cc-set-body">${bodyHtml}</div>
      `;
      modalBackdrop.classList.add('open');

      document.getElementById('btn-close-cc-set').onclick = closeModal;
      modalBox.querySelectorAll('.cc-set-tab').forEach(b => { b.onclick = () => { sub = b.dataset.sub; renderModal(); }; });

      if (sub === 'engine') {
        document.getElementById('sel-rev-eng').onchange = (e) => { s.reviewEngine = e.target.value; localStorage.setItem('cc_sf_rev_engine', s.reviewEngine); onChanged(); };
        document.getElementById('sel-rev-str').onchange = (e) => { s.reviewStrength = e.target.value; localStorage.setItem('cc_sf_rev_str', s.reviewStrength); onChanged(); };
        document.getElementById('sel-an-eng').onchange = (e) => { s.engineId = e.target.value; s.enabled = (s.engineId !== 'off'); localStorage.setItem('cc_sf_engine', s.engineId); onChanged(); };
        document.getElementById('sel-an-time').onchange = (e) => { s.maxTimeSec = Number(e.target.value); localStorage.setItem('cc_sf_maxtime', String(s.maxTimeSec)); onChanged(); };
        document.getElementById('sel-an-lines').onchange = (e) => { s.multiPv = Number(e.target.value); localStorage.setItem('cc_sf_mpv', String(s.multiPv)); onChanged(); };
        document.getElementById('chk-cloud-max').onchange = (e) => { s.cloudMax = e.target.checked; localStorage.setItem('cc_sf_cloud', s.cloudMax ? '1' : '0'); renderModal(); onChanged(); };
      } else if (sub === 'ui') {
        document.getElementById('chk-ui-eval').onchange = (e) => { s.showEvalBar = e.target.checked; onChanged(); };
        document.getElementById('chk-ui-arrow').onchange = (e) => { s.showBestArrow = e.target.checked; onChanged(); };
        document.getElementById('chk-ui-badge').onchange = (e) => { s.showBadges = e.target.checked; onChanged(); };
        document.getElementById('chk-ui-sound').onchange = (e) => { Sound.setEnabled(e.target.checked); document.getElementById('btn-sound-quick').textContent = e.target.checked ? '🔊' : '🔇'; };
      } else {
        modalBox.querySelectorAll('.theme-swatch').forEach(el => {
          el.onclick = () => {
            state.theme = el.dataset.tk;
            localStorage.setItem('cc_board_theme', state.theme);
            if (state.activeBoard) state.activeBoard.setTheme(state.theme);
            renderModal();
          };
        });
      }
    }
    renderModal();
  }

  // Sidebar wiring (4 focused tabs: Phân tích first!)
  document.getElementById('nav-home-logo').addEventListener('click', e => { e.preventDefault(); navigate('analysis'); });
  document.querySelectorAll('#sidebar-nav .nav-item').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });
  document.getElementById('btn-settings-quick').onclick = () => openDiamondEngineSettingsModal(() => {}, 'engine');
  document.getElementById('btn-re-quick').onclick = () => window.open('/re', '_blank');
  document.getElementById('btn-sound-quick').onclick = (e) => {
    const next = !Sound.isEnabled();
    Sound.setEnabled(next);
    e.currentTarget.textContent = next ? '🔊' : '🔇';
  };

  async function boot() {
    syncSidebar();
    try {
      const [ecoRes, liveRes, archRes] = await Promise.all([
        fetch('/api/eco/families').then(r => r.json()),
        fetch('/api/live-game').then(r => r.json()),
        fetch('/api/magnus-games').then(r => r.json()),
      ]);
      state.ecoFamilies = ecoRes.families || [];
      state.ecoTotal = ecoRes.total || 61195;
      state.featuredGame = (liveRes && liveRes.moves?.length) ? hydrateLiveGame(liveRes) : parsePGN(BRILLIANT_DEMO_PGN);
      state.magnusGames = archRes.games || [];
    } catch {}

    const params = new URLSearchParams(window.location.search);
    const qGameId = params.get('gameId');
    if (qGameId) {
      try {
        const gRes = await fetch('/api/chesscom-live-game?id=' + encodeURIComponent(qGameId)).then(r => r.json());
        if (gRes && !gRes.error && gRes.moves?.length) {
          navigate('analysis', { game: hydrateLiveGame(gRes), autoReview: true, initialTab: 'review' });
          return;
        }
      } catch {}
    }
    if (window.location.pathname.startsWith('/openings')) {
      navigate('openings');
      return;
    }
    if (window.location.pathname.startsWith('/middlegame')) {
      navigate('middlegame');
      return;
    }
    if (window.location.pathname.startsWith('/endgame')) {
      navigate('endgame');
      return;
    }
    navigate('analysis');
  }

  boot();
})();
