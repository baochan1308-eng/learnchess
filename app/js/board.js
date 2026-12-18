// Interactive Chess.com <wc-chess-board> Clone Component
// Supports drag & drop, click-to-move, legal dots, promotion picker, right-click arrows/highlights, themes, flip, thumbnails
window.ChessBoardUI = (() => {
  const { sqToRC, rcToSq, pieceColor, pieceType } = window.ChessCore;
  const PIECES = window.CHESS_PIECES;

  const THEMES = {
    slate:      { name: 'Slate Xanh Đậm (Mặc định)', light: '#7b8a9b', dark: '#465261', hi: 'rgba(246, 246, 105, 0.48)' },
    green:      { name: 'Chess.com Xanh Cổ điển',    light: '#eeeed2', dark: '#769656', hi: 'rgba(246, 246, 105, 0.55)' },
    brown:      { name: 'Gỗ Óc Chó (Walnut)',        light: '#f0d9b5', dark: '#b58863', hi: 'rgba(246, 246, 105, 0.52)' },
    icy:        { name: 'Icy Sea',                   light: '#d9e4e8', dark: '#7a9db3', hi: 'rgba(246, 246, 105, 0.52)' },
    tournament: { name: 'Tournament',                light: '#eae9d2', dark: '#4b7399', hi: 'rgba(246, 246, 105, 0.52)' },
  };

  function getPieceSvg(p) {
    if (!p) return '';
    const key = (pieceColor(p) === 'w' ? 'w' : 'b') + pieceType(p);
    return PIECES[key] || '';
  }

  // Render a lightweight static mini board (for Home dashboard cards & Watch list!)
  function renderThumbnail(container, fen, themeKey = 'slate', lastMove = null) {
    const c = new window.ChessCore.Chess(fen);
    const theme = THEMES[themeKey] || THEMES.slate;
    container.innerHTML = '';
    container.className = 'mini-board';
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = rcToSq(r, f);
        const div = document.createElement('div');
        div.className = 'mini-sq';
        div.style.background = (r + f) % 2 === 0 ? theme.light : theme.dark;
        if (lastMove && (lastMove.from === sq || lastMove.to === sq)) {
          div.style.boxShadow = `inset 0 0 0 99px ${theme.hi}`;
        }
        const p = c.board[r][f];
        if (p) div.innerHTML = getPieceSvg(p);
        container.appendChild(div);
      }
    }
  }

  class Board {
    constructor(container, opts = {}) {
      this.container = container;
      this.chess = opts.chess || new window.ChessCore.Chess();
      this.flipped = !!opts.flipped;
      this.interactive = opts.interactive !== false;
      this.allowedColor = opts.allowedColor || null; // 'w', 'b', or null (both)
      this.themeKey = opts.theme || localStorage.getItem('cc_board_theme') || 'slate';
      this.onMove = opts.onMove || (() => {});

      this.selectedSq = null;
      this.legalTargets = [];
      this.lastMove = null;
      this.moveBadge = null; // { sq, key, glyph, color, bg }
      this.engineArrow = null; // { from, to, color }
      this.threatArrow = null; // { from, to, color }
      this.coachArrows = [];   // [{ from, to, color }] from CEE board_markings / review arrows
      this.userArrows = [];
      this.userHighlights = new Set();
      this.rightDragFrom = null;
      this.dragState = null;

      this._buildDom();
      this.render();
    }

    _buildDom() {
      this.container.innerHTML = '';
      this.container.classList.add('cc-board-host');
      this.gridEl = document.createElement('div');
      this.gridEl.className = 'cc-board-grid';
      this.svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svgEl.setAttribute('viewBox', '0 0 800 800');
      this.svgEl.classList.add('cc-board-arrows');
      this.promoEl = document.createElement('div');
      this.promoEl.className = 'cc-promo-overlay';
      this.promoEl.style.display = 'none';

      this.container.appendChild(this.gridEl);
      this.container.appendChild(this.svgEl);
      this.container.appendChild(this.promoEl);

      this.gridEl.addEventListener('contextmenu', e => e.preventDefault());
      this.gridEl.addEventListener('pointerdown', e => this._onPointerDown(e));
      window.addEventListener('pointermove', this._boundMove = (e) => this._onPointerMove(e));
      window.addEventListener('pointerup', this._boundUp = (e) => this._onPointerUp(e));
    }

    destroy() {
      window.removeEventListener('pointermove', this._boundMove);
      window.removeEventListener('pointerup', this._boundUp);
    }

    setTheme(key) {
      if (THEMES[key]) {
        this.themeKey = key;
        localStorage.setItem('cc_board_theme', key);
        this.render();
      }
    }

    setFlip(v) { this.flipped = !!v; this.render(); }
    flip() { this.flipped = !this.flipped; this.render(); }
    setEngineArrow(arrow) { this.engineArrow = arrow; this._renderArrows(); }
    setThreatArrow(arrow) { this.threatArrow = arrow; this._renderArrows(); }
    setCoachArrows(arrows) { this.coachArrows = Array.isArray(arrows) ? arrows : []; this._renderArrows(); }
    setMoveBadge(badge) { this.moveBadge = badge; this.render(); }
    clearAnnotations() { this.userArrows = []; this.userHighlights.clear(); this.render(); }

    _sqFromClient(clientX, clientY) {
      const rect = this.gridEl.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
      const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
      const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
      const r = this.flipped ? 7 - row : row;
      const c = this.flipped ? 7 - col : col;
      return rcToSq(r, c);
    }

    _sqCenter(sq) {
      const [r, c] = sqToRC(sq);
      const vr = this.flipped ? 7 - r : r;
      const vc = this.flipped ? 7 - c : c;
      return [vc * 100 + 50, vr * 100 + 50];
    }

    _canInteractColor(color) {
      if (!this.interactive) return false;
      if (this.chess.turn !== color) return false;
      if (this.allowedColor && this.allowedColor !== color) return false;
      return true;
    }

    _onPointerDown(e) {
      const sq = this._sqFromClient(e.clientX, e.clientY);
      if (!sq) return;

      // Right-click highlight / arrow
      if (e.button === 2) {
        this.rightDragFrom = sq;
        return;
      }
      if (e.button !== 0) return;

      // Clear right-click drawings on left click
      if (this.userArrows.length || this.userHighlights.size) {
        this.userArrows = [];
        this.userHighlights.clear();
      }

      const piece = this.chess.get(sq);

      // If clicking a legal destination of already-selected piece
      if (this.selectedSq && this.legalTargets.some(m => m.to === sq)) {
        this._tryExecuteMove(this.selectedSq, sq);
        return;
      }

      if (piece && this._canInteractColor(pieceColor(piece))) {
        this.selectedSq = sq;
        this.legalTargets = this.chess.legalMoves(sq);
        this.render();

        // Start ghost drag
        const ghost = document.createElement('div');
        ghost.className = 'cc-drag-ghost';
        ghost.innerHTML = getPieceSvg(piece);
        const sz = this.gridEl.getBoundingClientRect().width / 8;
        ghost.style.width = sz + 'px';
        ghost.style.height = sz + 'px';
        ghost.style.left = (e.clientX - sz / 2) + 'px';
        ghost.style.top = (e.clientY - sz / 2) + 'px';
        document.body.appendChild(ghost);
        this.dragState = { from: sq, ghost, sz, moved: false, startX: e.clientX, startY: e.clientY };
        const sqEl = this.gridEl.querySelector(`[data-sq="${sq}"] .cc-piece`);
        if (sqEl) sqEl.style.opacity = '0.25';
      } else {
        this.selectedSq = null;
        this.legalTargets = [];
        this.render();
      }
    }

    _onPointerMove(e) {
      if (!this.dragState) return;
      if (Math.hypot(e.clientX - this.dragState.startX, e.clientY - this.dragState.startY) > 4) {
        this.dragState.moved = true;
      }
      this.dragState.ghost.style.left = (e.clientX - this.dragState.sz / 2) + 'px';
      this.dragState.ghost.style.top = (e.clientY - this.dragState.sz / 2) + 'px';
    }

    _onPointerUp(e) {
      if (e.button === 2 && this.rightDragFrom) {
        const toSq = this._sqFromClient(e.clientX, e.clientY);
        const fromSq = this.rightDragFrom;
        this.rightDragFrom = null;
        if (toSq) {
          if (toSq === fromSq) {
            if (this.userHighlights.has(toSq)) this.userHighlights.delete(toSq);
            else this.userHighlights.add(toSq);
          } else {
            const idx = this.userArrows.findIndex(a => a.from === fromSq && a.to === toSq);
            if (idx >= 0) this.userArrows.splice(idx, 1);
            else this.userArrows.push({ from: fromSq, to: toSq, color: 'rgba(255, 170, 0, 0.85)' });
          }
          this.render();
        }
        return;
      }

      if (!this.dragState) return;
      const ds = this.dragState;
      this.dragState = null;
      ds.ghost.remove();
      const targetSq = this._sqFromClient(e.clientX, e.clientY);
      if (ds.moved && targetSq && targetSq !== ds.from) {
        if (this.legalTargets.some(m => m.to === targetSq)) {
          this._tryExecuteMove(ds.from, targetSq);
          return;
        }
      }
      this.render();
    }

    _tryExecuteMove(from, to) {
      const candidates = this.legalTargets.filter(m => m.from === from && m.to === to);
      if (!candidates.length) return;
      if (candidates.some(m => m.promotion)) {
        this._showPromotion(from, to, pieceColor(this.chess.get(from)));
        return;
      }
      this._commitMove(from, to);
    }

    _showPromotion(from, to, color) {
      this.promoEl.innerHTML = '';
      this.promoEl.style.display = 'flex';
      const box = document.createElement('div');
      box.className = 'cc-promo-picker';
      for (const pr of ['q', 'r', 'b', 'n']) {
        const btn = document.createElement('button');
        btn.className = 'cc-promo-btn';
        btn.innerHTML = PIECES[color + pr];
        btn.onclick = () => {
          this.promoEl.style.display = 'none';
          this._commitMove(from, to, pr);
        };
        box.appendChild(btn);
      }
      this.promoEl.appendChild(box);
    }

    _commitMove(from, to, promotion) {
      this.selectedSq = null;
      this.legalTargets = [];
      const mv = this.chess.move({ from, to, promotion });
      if (!mv) return;
      this.lastMove = { from: mv.from, to: mv.to };
      this.engineArrow = null;
      this.render();
      this.onMove(mv);
    }

    _renderArrows() {
      const arrows = [...this.userArrows, ...this.coachArrows];
      if (this.threatArrow) arrows.push(this.threatArrow);
      if (this.engineArrow) arrows.push(this.engineArrow);
      let defs = `<defs>`;
      let bodies = '';
      arrows.forEach((a, i) => {
        if (!a || !a.from || !a.to || a.from === a.to) return;
        const [x1, y1] = this._sqCenter(a.from);
        const [x2, y2] = this._sqCenter(a.to);
        const dx = x2 - x1, dy = y2 - y1;
        const len = Math.hypot(dx, dy) || 1;
        const ex = x2 - (dx / len) * 26;
        const ey = y2 - (dy / len) * 26;
        const col = a.color || 'rgba(129, 182, 76, 0.88)';
        defs += `<marker id="ah-${i}" markerWidth="4.2" markerHeight="4.2" refX="2.1" refY="2.1" orient="auto"><polygon points="0 0, 4.2 2.1, 0 4.2" fill="${col}"/></marker>`;
        bodies += `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${col}" stroke-width="19" stroke-linecap="round" marker-end="url(#ah-${i})"/>`;
      });
      defs += `</defs>`;
      this.svgEl.innerHTML = defs + bodies;
    }

    render() {
      const theme = THEMES[this.themeKey] || THEMES.slate;
      const inChk = this.chess.inCheck();
      const kingRC = inChk ? this.chess.findKing(this.chess.turn) : null;
      const kingSq = kingRC ? rcToSq(kingRC[0], kingRC[1]) : null;
      const targetMap = new Map();
      for (const m of this.legalTargets) targetMap.set(m.to, m);

      this.gridEl.innerHTML = '';
      for (let vr = 0; vr < 8; vr++) {
        for (let vc = 0; vc < 8; vc++) {
          const r = this.flipped ? 7 - vr : vr;
          const c = this.flipped ? 7 - vc : vc;
          const sq = rcToSq(r, c);
          const isLight = (r + c) % 2 === 0;
          const cell = document.createElement('div');
          cell.className = 'cc-sq';
          cell.dataset.sq = sq;
          cell.style.background = isLight ? theme.light : theme.dark;

          if (this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq)) {
            const hiCol = (this.moveBadge && this.moveBadge.bg) ? this.moveBadge.bg : theme.hi;
            cell.style.boxShadow = `inset 0 0 0 999px ${hiCol}`;
          }
          if (this.selectedSq === sq) {
            cell.style.boxShadow = 'inset 0 0 0 999px rgba(246, 246, 105, 0.65)';
          }
          if (this.userHighlights.has(sq)) {
            cell.style.boxShadow = 'inset 0 0 0 999px rgba(235, 97, 80, 0.72)';
          }
          if (kingSq === sq) {
            cell.style.background = 'radial-gradient(circle, #ff4b4b 0%, #c82333 65%, transparent 100%), ' + (isLight ? theme.light : theme.dark);
          }

          if (vc === 0) {
            const rk = document.createElement('span');
            rk.className = 'cc-coord cc-coord-r';
            rk.style.color = isLight ? theme.dark : theme.light;
            rk.textContent = String(8 - r);
            cell.appendChild(rk);
          }
          if (vr === 7) {
            const fl = document.createElement('span');
            fl.className = 'cc-coord cc-coord-f';
            fl.style.color = isLight ? theme.dark : theme.light;
            fl.textContent = sq[0];
            cell.appendChild(fl);
          }

          const p = this.chess.board[r][c];
          if (p) {
            const pe = document.createElement('div');
            pe.className = 'cc-piece';
            pe.innerHTML = getPieceSvg(p);
            cell.appendChild(pe);
          }

          const legal = targetMap.get(sq);
          if (legal) {
            const ind = document.createElement('div');
            ind.className = p || legal.enPassant ? 'cc-ring' : 'cc-dot';
            cell.appendChild(ind);
          }

          if (this.moveBadge && this.moveBadge.sq === sq) {
            const b = document.createElement('div');
            b.className = 'cc-move-badge';
            if (this.moveBadge.key && window.StockfishClient?.renderClassIconSvg) {
              b.style.background = 'transparent';
              b.innerHTML = window.StockfishClient.renderClassIconSvg(this.moveBadge.key, 26);
            } else {
              b.style.background = this.moveBadge.color;
              b.textContent = this.moveBadge.glyph;
            }
            cell.appendChild(b);
          }

          this.gridEl.appendChild(cell);
        }
      }
      this._renderArrows();
    }
  }

  return { Board, THEMES, renderThumbnail, getPieceSvg };
})();
