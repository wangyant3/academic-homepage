/* =========================================================
   弈 · 围棋 — 页面交互与棋盘绘制
   ========================================================= */
(function () {
  'use strict';

  var E = window.GoEngine;
  var BLACK = E.BLACK;
  var WHITE = E.WHITE;
  var KOMI = E.KOMI;
  var CHAMPION = window.GoChampion;
  var SEARCH_BUDGET = { easy: 8, normal: 16, strong: 32 };

  var canvas = document.getElementById('board');
  var ctx = canvas.getContext('2d');

  /* ---------- DOM ---------- */

  function $(id) { return document.getElementById(id); }

  var el = {
    boardShell: $('boardShell'),
    toast: $('toast'),
    soundBtn: $('soundBtn'),
    rulesBtn: $('rulesBtn'),
    player: { 1: $('playerBlack'), 2: $('playerWhite') },
    role: { 1: $('roleBlack'), 2: $('roleWhite') },
    caps: { 1: $('capsBlack'), 2: $('capsWhite') },
    recommendToggle: $('recommendToggle'),
    recommendStatus: $('recommendStatus'),
    modeSeg: $('modeSeg'),
    levelField: $('levelField'),
    levelSeg: $('levelSeg'),
    colorField: $('colorField'),
    colorSeg: $('colorSeg'),
    undoBtn: $('undoBtn'),
    passBtn: $('passBtn'),
    resignBtn: $('resignBtn'),
    newBtn: $('newBtn'),
    moveCount: $('moveCount'),
    moveList: $('moveList'),
    logEmpty: $('logEmpty'),
    turnStone: $('turnStone'),
    turnLabel: $('turnLabel'),
    turnHint: $('turnHint'),
    metaText: $('metaText'),
    hintText: $('hintText'),
    keyHints: $('keyHints'),
    scorePanel: $('scorePanel'),
    scoreHint: $('scoreHint'),
    blackDetail: $('blackDetail'),
    whiteDetail: $('whiteDetail'),
    blackTotal: $('blackTotal'),
    whiteTotal: $('whiteTotal'),
    scoreVerdict: $('scoreVerdict'),
    resumeBtn: $('resumeBtn'),
    confirmScoreBtn: $('confirmScoreBtn'),
    replayBtn: $('replayBtn'),
    modal: $('modal'),
    modalBackdrop: $('modalBackdrop'),
    modalClose: $('modalClose'),
    modalTitle: $('modalTitle'),
    modalBody: $('modalBody'),
    modalActions: $('modalActions')
  };

  /* ---------- 偏好 ---------- */

  function loadPrefs() {
    var p = {
      size: 9,
      mode: 'ai',
      level: 'normal',
      playerColor: BLACK,
      sound: true
    };
    try {
      var raw = localStorage.getItem('go.prefs.v1');
      if (!raw) return p;
      var saved = JSON.parse(raw);
      if (saved.mode === 'ai' || saved.mode === 'pvp') p.mode = saved.mode;
      if (saved.level === 'easy' || saved.level === 'normal' || saved.level === 'strong') p.level = saved.level;
      if (saved.playerColor === BLACK || saved.playerColor === WHITE) p.playerColor = saved.playerColor;
      if (typeof saved.sound === 'boolean') p.sound = saved.sound;
    } catch (err) { /* ignore */ }
    return p;
  }

  var prefs = loadPrefs();

  function savePrefs() {
    try {
      localStorage.setItem('go.prefs.v1', JSON.stringify({
        mode: state.mode,
        level: state.level,
        playerColor: state.playerColor,
        sound: state.sound
      }));
    } catch (err) { /* ignore */ }
  }

  /* ---------- 状态 ---------- */

  var state = {
    size: prefs.size,
    mode: prefs.mode,
    level: prefs.level,
    playerColor: prefs.playerColor,
    sound: prefs.sound,
    board: E.createBoard(prefs.size),
    turn: BLACK,
    koPoint: -1,
    captures: { 1: 0, 2: 0 },
    moveLog: [],
    history: [],
    positions: new Set(),
    passes: 0,
    lastMove: -1,
    phase: 'playing',
    dead: new Set(),
    score: null,
    result: null
  };

  var ui = {
    hover: -1,
    anim: null,
    recommendationsOn: true,
    recommendations: [],
    recommendationKey: '',
    thinking: false,
    aiTimer: null,
    aiGen: 0,
    toastTimer: null,
    modalOpen: false,
    modalDismissible: true,
    lastFocus: null,
    lastLogCount: -1,
    raf: null
  };

  var view = { size: 0, px: 0, dpr: 1, pad: 0, cell: 0 };
  var sprites = { black: null, white: null };
  var texture = null;

  /* ---------- 开局 ---------- */

  function newGame() {
    cancelAI();
    closeModal();

    state.board = E.createBoard(state.size);
    state.turn = BLACK;
    state.koPoint = -1;
    state.captures = { 1: 0, 2: 0 };
    state.moveLog = [];
    state.history = [];
    state.positions = new Set([E.hashPosition(state.board, BLACK)]);
    state.passes = 0;
    state.lastMove = -1;
    state.phase = 'playing';
    state.dead = new Set();
    state.score = null;
    state.result = null;

    ui.hover = -1;
    ui.anim = null;
    ui.lastLogCount = -1;

    resizeBoard();
    updateUI();
    requestDraw();
    maybeAI();

    requestAnimationFrame(function () {
      if (window.scrollY > 8) {
        window.scrollTo({
          top: 0,
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
      }
    });
  }

  /* ---------- 落子与规则 ---------- */

  function pushHistory() {
    state.history.push({
      board: state.board.slice(),
      turn: state.turn,
      koPoint: state.koPoint,
      captures: { 1: state.captures[1], 2: state.captures[2] },
      moveLog: state.moveLog.slice(),
      positions: Array.from(state.positions),
      passes: state.passes,
      lastMove: state.lastMove
    });
  }

  function playStone(idx, byAI) {
    if (state.phase !== 'playing') return false;
    if (idx < 0 || idx >= state.board.length) return false;

    var color = state.turn;
    if (byAI && state.mode === 'ai' && color !== 3 - state.playerColor) return false;

    var sim = E.simulateMove(state.board, state.size, idx, color, state.koPoint);
    if (!sim.ok) {
      if (!byAI) showToast(reasonText(sim.reason));
      return false;
    }

    var nextHash = E.hashPosition(sim.board, 3 - color);
    if (state.positions.has(nextHash)) {
      if (!byAI) showToast('全局同形：这手棋会造成重复局面');
      return false;
    }

    pushHistory();

    state.board = sim.board;
    state.captures[color] += sim.captured;
    state.koPoint = sim.koPoint;
    state.positions.add(nextHash);
    state.turn = 3 - color;
    state.passes = 0;
    state.lastMove = idx;
    state.moveLog.push({ color: color, idx: idx, captured: sim.captured, pass: false });

    ui.anim = { idx: idx, start: performance.now() };
    ui.hover = -1;

    stoneSound(color, sim.captured);
    updateUI();
    requestDraw();
    maybeAI();
    return true;
  }

  function passTurn(byAI) {
    if (state.phase !== 'playing') return false;
    var color = state.turn;
    if (byAI && state.mode === 'ai' && color !== 3 - state.playerColor) return false;
    if (!byAI && state.mode === 'ai' && color !== state.playerColor) return false;

    pushHistory();
    state.moveLog.push({ color: color, idx: -1, captured: 0, pass: true });
    state.koPoint = -1;
    state.turn = 3 - color;
    state.passes += 1;
    ui.anim = null;
    ui.hover = -1;

    updateUI();
    requestDraw();

    if (state.passes >= 2) {
      enterScoring();
    } else {
      maybeAI();
    }
    return true;
  }

  function humanPass() {
    if (state.phase !== 'playing') return;
    if (state.mode === 'ai' && state.turn !== state.playerColor) return;
    passTurn(false);
  }

  function canUndo() {
    if (state.phase !== 'playing' || state.history.length === 0) return false;
    if (state.mode === 'pvp') return state.moveLog.length > 0;
    return state.moveLog.some(function (m) { return m.color === state.playerColor; });
  }

  function undo() {
    if (!canUndo()) return;
    cancelAI();

    var plies = 1;
    if (state.mode === 'ai') {
      var last = state.moveLog[state.moveLog.length - 1];
      if (last && last.color === 3 - state.playerColor) plies = 2;
    }

    for (var i = 0; i < plies && state.history.length; i++) {
      var snap = state.history.pop();
      state.board = snap.board;
      state.turn = snap.turn;
      state.koPoint = snap.koPoint;
      state.captures = snap.captures;
      state.moveLog = snap.moveLog;
      state.positions = new Set(snap.positions);
      state.passes = snap.passes;
      state.lastMove = snap.lastMove;
    }

    ui.hover = -1;
    ui.anim = null;
    updateUI();
    requestDraw();
    maybeAI();
  }

  /* ---------- AI ---------- */

  function championPosition() {
    return CHAMPION.position(state.board, state.turn, state.koPoint, state.passes,
      state.history.slice(-7).map(function (past) { return past.board; }), state.positions);
  }

  function refreshRecommendations() {
    var enabled = ui.recommendationsOn && state.phase === 'playing';
    var key = enabled ? E.hashPosition(state.board, state.turn) + ':' + state.moveLog.length : '';
    if (key === ui.recommendationKey) return;
    ui.recommendationKey = key;
    ui.recommendations = [];
    requestDraw();
    if (!enabled) {
      el.recommendStatus.textContent = '';
      return;
    }
    el.recommendStatus.textContent = 'G' + window.GoChampionGeneration + ' 分析中…';
    var active = function () { return ui.recommendationKey === key; };
    CHAMPION.recommend(championPosition(), active).then(function (candidates) {
      if (!active()) return;
      ui.recommendations = candidates.filter(function (move) { return move.idx >= 0; });
      el.recommendStatus.textContent = candidates.map(function (move) {
        var point = move.idx < 0 ? '停一手' : E.coordName(state.size, move.idx);
        return point + ' ' + Math.round(move.prior * 100) + '%';
      }).join(' · ');
      requestDraw();
    }).catch(function (error) {
      if (active()) el.recommendStatus.textContent = '模型未能加载，请刷新页面。';
      console.error(error);
    });
  }

  function cancelAI() {
    if (ui.aiTimer) {
      clearTimeout(ui.aiTimer);
      ui.aiTimer = null;
    }
    ui.aiGen += 1;
    ui.thinking = false;
  }

  function maybeAI() {
    if (state.phase !== 'playing' || state.mode !== 'ai') return;
    var aiColor = 3 - state.playerColor;
    if (state.turn !== aiColor) return;
    if (ui.aiTimer) return;

    var gen = ++ui.aiGen;
    ui.thinking = true;
    updateUI();

    ui.aiTimer = setTimeout(async function () {
      if (gen !== ui.aiGen) return;
      ui.aiTimer = null;
      if (state.phase !== 'playing' || state.mode !== 'ai' || state.turn !== aiColor) {
        ui.thinking = false;
        updateUI();
        return;
      }

      var move;
      try {
        move = await CHAMPION.choose(championPosition(), SEARCH_BUDGET[state.level], function () {
          return gen === ui.aiGen;
        });
      } catch (err) {
        console.error('AI error', err);
        if (gen !== ui.aiGen) return;
        ui.thinking = false;
        updateUI();
        showToast('擂主模型未能运行，请刷新页面或切换双人模式。');
        return;
      }

      if (gen !== ui.aiGen) return;
      ui.thinking = false;

      if (!move || move.idx == null || move.idx < 0) {
        passTurn(true);
      } else if (!playStone(move.idx, true)) {
        passTurn(true);
      }
    }, 30);
  }

  /* ---------- 终局 ---------- */

  function enterScoring() {
    cancelAI();
    state.phase = 'scoring';
    state.dead = new Set();
    state.koPoint = -1;
    state.score = E.scorePosition(state.board, state.size, state.dead, KOMI);
    ui.hover = -1;
    ui.anim = null;
    updateUI();
    requestDraw();
    revealScorePanel();
  }

  function revealScorePanel() {
    setTimeout(function () {
      if (state.phase !== 'scoring') return;
      var rect = el.scorePanel.getBoundingClientRect();
      var overflowBottom = rect.bottom - (window.innerHeight - 16);
      var overflowTop = 12 - rect.top;
      if (overflowBottom > 0) {
        window.scrollTo(0, window.scrollY + overflowBottom);
      } else if (overflowTop > 0) {
        window.scrollTo(0, Math.max(0, window.scrollY - overflowTop));
      }
    }, 120);
  }

  function recomputeScore() {
    state.score = E.scorePosition(state.board, state.size, state.dead, KOMI);
  }

  function toggleDeadAt(idx) {
    if (state.phase !== 'scoring' || idx < 0) return;
    if (!state.board[idx]) return;
    var group = E.groupInfo(state.board, state.size, idx);
    if (!group) return;

    var allDead = group.stones.every(function (s) { return state.dead.has(s); });
    for (var i = 0; i < group.stones.length; i++) {
      if (allDead) state.dead.delete(group.stones[i]);
      else state.dead.add(group.stones[i]);
    }

    recomputeScore();
    updateUI();
    requestDraw();
  }

  function resumeGame() {
    if (state.phase !== 'scoring') return;
    state.phase = 'playing';
    state.dead = new Set();
    state.score = null;
    state.passes = 0;
    ui.hover = -1;
    updateUI();
    requestDraw();
    maybeAI();

    requestAnimationFrame(function () {
      var rect = el.boardShell.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        el.boardShell.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'center'
        });
      }
    });
  }

  function confirmScore() {
    if (state.phase !== 'scoring' || !state.score) return;
    state.phase = 'finished';
    state.result = {
      reason: 'score',
      winner: state.score.winner
    };
    updateUI();
    requestDraw();
    showResultModal();
  }

  function finishByResign(resigner) {
    cancelAI();
    state.phase = 'finished';
    state.result = {
      reason: 'resign',
      winner: 3 - resigner,
      resigner: resigner
    };
    state.score = null;
    state.dead = new Set();
    updateUI();
    requestDraw();
    showResultModal();
  }

  /* ---------- 界面刷新 ---------- */

  function fmt(value) {
    var rounded = Math.round(value * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function colorName(color) {
    return color === BLACK ? '黑棋' : '白棋';
  }

  function colorShort(color) {
    return color === BLACK ? '黑' : '白';
  }

  function updateUI() {
    renderPlayers();
    renderTurn();
    renderLog();
    renderScorePanel();
    renderControls();
    renderHint();
    updateMeta();
    refreshRecommendations();
  }

  function renderPlayers() {
    var aiColor = 3 - state.playerColor;
    for (var color = 1; color <= 2; color++) {
      var isAI = state.mode === 'ai' && color === aiColor;
      var role;
      if (state.mode === 'ai') {
        role = isAI
          ? (ui.thinking ? '思考中…' : '擂主 G' + window.GoChampionGeneration)
          : '你';
      } else {
        role = '双人对弈';
      }
      el.role[color].textContent = role;
      el.caps[color].textContent = String(state.captures[color] || 0);
      el.player[color].classList.toggle('is-active', state.phase === 'playing' && state.turn === color);
      el.player[color].classList.toggle('is-thinking', isAI && ui.thinking && state.phase === 'playing');
    }
  }

  function renderTurn() {
    var label = '';
    var hint = '';
    var turnColor = state.turn;

    if (state.phase === 'playing') {
      if (state.mode === 'ai') {
        if (state.turn === state.playerColor) {
          label = '你的回合';
          hint = '执' + colorShort(state.playerColor) + ' · 第 ' + (state.moveLog.length + 1) + ' 手';
        } else {
          label = ui.thinking ? '电脑思考中' : '电脑回合';
          hint = '执' + colorShort(3 - state.playerColor) + ' · 第 ' + (state.moveLog.length + 1) + ' 手';
        }
      } else {
        label = colorName(state.turn) + '行棋';
        hint = '第 ' + (state.moveLog.length + 1) + ' 手';
      }
    } else if (state.phase === 'scoring') {
      label = '终局判定';
      hint = '标记死子 · 中国规则';
    } else {
      label = '对局结束';
      if (state.result) {
        turnColor = state.result.winner;
        if (state.result.reason === 'resign') {
          hint = colorName(state.result.winner) + '中盘胜';
        } else if (state.score) {
          hint = colorName(state.result.winner) + '胜 ' + fmt(state.score.diff) + ' 目';
        }
      }
    }

    el.turnLabel.textContent = label;
    el.turnHint.textContent = hint;
    el.turnStone.className = 'turn__stone stone ' + (turnColor === WHITE ? 'white' : 'black');
    el.turnStone.classList.toggle('is-thinking', state.phase === 'playing' && ui.thinking);
    el.turnStone.classList.toggle('is-dim', state.phase === 'scoring');
  }

  function renderLog() {
    var count = state.moveLog.length;
    var nearBottom = el.moveList.scrollHeight - el.moveList.scrollTop - el.moveList.clientHeight < 26;
    var prevScroll = el.moveList.scrollTop;
    var prevCount = ui.lastLogCount;

    if (count === 0) {
      el.moveList.innerHTML = '';
      el.logEmpty.hidden = false;
    } else {
      var html = '';
      for (var i = 0; i < count; i++) {
        var m = state.moveLog[i];
        var last = i === count - 1;
        html += '<li class="log__row' + (last ? ' is-last' : '') + '">' +
          '<span class="log__no">' + (i + 1) + '</span>' +
          '<span class="log__dot ' + (m.color === BLACK ? 'is-black' : 'is-white') + '"></span>' +
          (m.pass
            ? '<span class="log__pass">停一手</span>'
            : '<span class="log__coord">' + E.coordName(state.size, m.idx) + '</span>') +
          (m.captured ? '<span class="log__capture">提 ' + m.captured + '</span>' : '') +
          '</li>';
      }
      el.moveList.innerHTML = html;
      el.logEmpty.hidden = true;
    }

    el.moveCount.textContent = count + ' 手';
    ui.lastLogCount = count;

    if (count > 0 && (count !== prevCount || nearBottom)) {
      el.moveList.scrollTop = el.moveList.scrollHeight;
    } else {
      el.moveList.scrollTop = prevScroll;
    }
  }

  function renderScorePanel() {
    var visible = !!state.score && (state.phase === 'scoring' || state.phase === 'finished');
    el.scorePanel.hidden = !visible;
    if (!visible) return;

    var s = state.score;
    el.blackDetail.textContent = s.blackStones + ' 子 + ' + s.blackTerritory + ' 地';
    el.blackTotal.textContent = fmt(s.blackTotal);
    el.whiteDetail.textContent = s.whiteStones + ' 子 + ' + s.whiteTerritory + ' 地 + ' + fmt(KOMI) + ' 贴';
    el.whiteTotal.textContent = fmt(s.whiteTotal);

    if (state.phase === 'scoring') {
      var marked = state.dead.size;
      el.scoreHint.textContent = marked
        ? '已标记 ' + marked + ' 枚死子 · 再次点击可取消'
        : '点击棋盘上的死子进行标记';
      el.scoreVerdict.textContent = s.winner
        ? colorName(s.winner) + '领先 ' + fmt(s.diff) + ' 目'
        : '当前为和棋';
      el.resumeBtn.hidden = false;
      el.confirmScoreBtn.hidden = false;
      el.replayBtn.hidden = true;
    } else {
      el.scoreHint.textContent = '终局结果 · 可查看棋盘';
      el.scoreVerdict.textContent = s.winner
        ? colorName(s.winner) + '胜 ' + fmt(s.diff) + ' 目'
        : '和棋';
      el.resumeBtn.hidden = true;
      el.confirmScoreBtn.hidden = true;
      el.replayBtn.hidden = false;
    }
  }

  function renderControls() {
    var humanCanAct = state.phase === 'playing' &&
      (state.mode === 'pvp' || state.turn === state.playerColor);

    el.undoBtn.disabled = !canUndo();
    el.passBtn.disabled = !humanCanAct;
    el.resignBtn.disabled = state.phase !== 'playing';
    el.newBtn.disabled = false;

    el.boardShell.classList.toggle('is-playable', humanCanAct);
    el.boardShell.classList.toggle('is-thinking', state.phase === 'playing' && ui.thinking);
    el.boardShell.classList.toggle('is-marking', state.phase === 'scoring');
  }

  function renderHint() {
    if (state.phase === 'playing') {
      if (state.mode === 'ai' && state.turn !== state.playerColor) {
        el.hintText.textContent = '电脑正在思考…';
      } else if (state.mode === 'pvp') {
        el.hintText.textContent = '点击交叉点落子 · ' + colorName(state.turn) + '行棋';
      } else {
        el.hintText.textContent = '点击交叉点落子 · 你执' + colorShort(state.playerColor);
      }
    } else if (state.phase === 'scoring') {
      el.hintText.textContent = '点击死子标记，再确认结算';
    } else {
      el.hintText.textContent = '对局结束 · 可从左侧重新开始';
    }
    el.keyHints.hidden = state.phase !== 'playing';
  }

  function updateMeta() {
    el.metaText.textContent = state.size + ' 路 · 中国规则';
  }

  function renderSettings() {
    setSegmented(el.modeSeg, state.mode);
    setSegmented(el.levelSeg, state.level);
    setSegmented(el.colorSeg, String(state.playerColor));
    el.levelField.hidden = state.mode !== 'ai';
    el.colorField.hidden = state.mode !== 'ai';
  }

  function setSegmented(container, value) {
    var buttons = container.querySelectorAll('button[data-value]');
    for (var i = 0; i < buttons.length; i++) {
      var active = buttons[i].getAttribute('data-value') === value;
      buttons[i].classList.toggle('is-active', active);
      buttons[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('is-show');
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-show');
    }, 2100);
  }

  function reasonText(reason) {
    if (reason === 'ko') return '打劫：不能立即回提，请先在别处落子';
    if (reason === 'suicide') return '禁入点：这手棋会让己方棋子无气';
    if (reason === 'occupied') return '这里已经有棋子了';
    return '这手棋不能下在这里';
  }

  /* ---------- 弹窗 ---------- */

  function openModal(opts) {
    el.modalTitle.textContent = opts.title || '';
    el.modalBody.innerHTML = opts.body || '';
    el.modalActions.innerHTML = '';

    var actions = opts.actions || [];
    for (var i = 0; i < actions.length; i++) {
      (function (action) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn' + (action.kind === 'primary' ? ' btn--primary' : action.kind === 'danger' ? ' btn--danger' : '');
        btn.textContent = action.label;
        btn.addEventListener('click', action.onClick);
        el.modalActions.appendChild(btn);
      })(actions[i]);
    }

    ui.modalDismissible = opts.dismissible !== false;
    el.modalClose.hidden = !ui.modalDismissible;
    ui.lastFocus = document.activeElement;
    ui.modalOpen = true;
    el.modal.hidden = false;
    document.body.classList.add('has-modal');

    requestAnimationFrame(function () {
      var primary = el.modalActions.querySelector('.btn--primary');
      var first = primary || el.modalActions.querySelector('button') || el.modalClose;
      if (first) first.focus({ preventScroll: true });
    });
  }

  function closeModal() {
    if (!ui.modalOpen) return;
    el.modal.hidden = true;
    ui.modalOpen = false;
    document.body.classList.remove('has-modal');
    el.modalBody.innerHTML = '';
    el.modalActions.innerHTML = '';
    if (ui.lastFocus && typeof ui.lastFocus.focus === 'function' && document.contains(ui.lastFocus)) {
      ui.lastFocus.focus({ preventScroll: true });
    }
  }

  function showRules() {
    openModal({
      title: '围棋规则',
      body:
        '<div class="rules">' +
          '<h3>怎么下</h3>' +
          '<p>黑棋先行，双方轮流在交叉点落子。棋子上下左右紧邻的空点是它的“气”；一块棋的气被全部堵住时，整块棋被提走。</p>' +
          '<h3>禁手</h3>' +
          '<p>不能自杀（落子后己方无气），也不能在打劫时立即回提。这里同时禁止造成全局同形的落子。</p>' +
          '<h3>终局</h3>' +
          '<p>双方连续“停一手”后进入终局。点击棋盘上的死子进行标记，再点“确认结算”。按中国规则数子：<b>盘上棋子 + 围空</b>，白棋贴 7.5 目。</p>' +
          '<h3>操作</h3>' +
          '<p>点击落子 · <kbd>U</kbd> 悔棋 · <kbd>P</kbd> 停一手。支持 9 路人机或双人对弈。</p>' +
        '</div>',
      actions: [{ label: '知道了', kind: 'primary', onClick: closeModal }]
    });
  }

  function showResultModal() {
    if (!state.result) return;
    var winner = state.result.winner;
    var body;

    if (state.result.reason === 'resign') {
      body =
        '<div class="result">' +
          '<p class="result__eyebrow">中盘胜</p>' +
          '<h3 class="result__headline">' + colorName(winner) + '胜</h3>' +
          '<p class="result__sub">' + colorName(state.result.resigner) + '认输，本局结束。</p>' +
        '</div>';
    } else {
      var s = state.score;
      body =
        '<div class="result">' +
          '<p class="result__eyebrow">中国规则 · 数子</p>' +
          '<h3 class="result__headline">' + (s.winner ? colorName(s.winner) + '胜 ' + fmt(s.diff) + ' 目' : '和棋') + '</h3>' +
          '<p class="result__sub">盘上棋子 + 围空，白贴 ' + fmt(KOMI) + ' 目</p>' +
          '<div class="result__score">' +
            '<div class="result__row"><span>黑棋</span><span>' + s.blackStones + ' 子 + ' + s.blackTerritory + ' 地</span><b>' + fmt(s.blackTotal) + '</b></div>' +
            '<div class="result__row"><span>白棋</span><span>' + s.whiteStones + ' 子 + ' + s.whiteTerritory + ' 地 + ' + fmt(KOMI) + ' 贴</span><b>' + fmt(s.whiteTotal) + '</b></div>' +
          '</div>' +
        '</div>';
    }

    openModal({
      title: '本局结果',
      body: body,
      actions: [
        { label: '查看棋盘', onClick: closeModal },
        {
          label: '再来一局',
          kind: 'primary',
          onClick: function () {
            closeModal();
            newGame();
          }
        }
      ]
    });
  }

  function confirmResign() {
    if (state.phase !== 'playing') return;
    var resigner = state.mode === 'ai' ? state.playerColor : state.turn;
    openModal({
      title: '确认认输？',
      body: '<p class="modal__text">' + colorName(resigner) + '认输后，本局立即结束。</p>',
      actions: [
        { label: '继续下棋', onClick: closeModal },
        {
          label: '认输',
          kind: 'danger',
          onClick: function () {
            closeModal();
            finishByResign(resigner);
          }
        }
      ]
    });
  }

  function guardRestart(action) {
    if (state.phase === 'finished' || state.moveLog.length === 0) {
      action();
      return;
    }
    openModal({
      title: '开始新对局？',
      body: '<p class="modal__text">当前棋局与棋谱将被清空。</p>',
      actions: [
        { label: '取消', onClick: closeModal },
        {
          label: '开始新局',
          kind: 'primary',
          onClick: function () {
            closeModal();
            action();
          }
        }
      ]
    });
  }

  /* ---------- 设置交互 ---------- */

  function applyRestartChange(apply) {
    guardRestart(function () {
      apply();
      savePrefs();
      renderSettings();
      newGame();
    });
  }

  el.recommendToggle.addEventListener('click', function () {
    ui.recommendationsOn = !ui.recommendationsOn;
    el.recommendToggle.setAttribute('aria-pressed', String(ui.recommendationsOn));
    refreshRecommendations();
  });

  el.modeSeg.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-value]');
    if (!btn) return;
    var value = btn.getAttribute('data-value');
    if (value === state.mode) return;
    applyRestartChange(function () { state.mode = value; });
  });

  el.colorSeg.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-value]');
    if (!btn) return;
    var value = Number(btn.getAttribute('data-value'));
    if (value === state.playerColor) return;
    applyRestartChange(function () { state.playerColor = value; });
  });

  el.levelSeg.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-value]');
    if (!btn) return;
    var value = btn.getAttribute('data-value');
    if (value === state.level) return;
    state.level = value;
    savePrefs();
    renderSettings();

    if (state.phase === 'playing' && state.mode === 'ai' && state.turn !== state.playerColor) {
      cancelAI();
      maybeAI();
    } else {
      updateUI();
    }
  });

  /* ---------- 按钮 ---------- */

  el.undoBtn.addEventListener('click', undo);
  el.passBtn.addEventListener('click', humanPass);
  el.resignBtn.addEventListener('click', confirmResign);
  el.newBtn.addEventListener('click', function () { guardRestart(newGame); });
  el.rulesBtn.addEventListener('click', showRules);
  el.resumeBtn.addEventListener('click', resumeGame);
  el.confirmScoreBtn.addEventListener('click', confirmScore);
  el.replayBtn.addEventListener('click', newGame);
  el.modalClose.addEventListener('click', function () {
    if (ui.modalDismissible) closeModal();
  });
  el.modalBackdrop.addEventListener('click', function () {
    if (ui.modalDismissible) closeModal();
  });

  el.soundBtn.addEventListener('click', function () {
    state.sound = !state.sound;
    savePrefs();
    updateSoundUI();
    if (state.sound) {
      ensureAudio();
      tickSound();
    }
  });

  /* ---------- 键盘 ---------- */

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && ui.modalOpen) {
      if (ui.modalDismissible) closeModal();
      return;
    }
    if (ui.modalOpen) return;
    var tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    var key = ev.key.toLowerCase();
    if (key === 'u') {
      ev.preventDefault();
      undo();
    } else if (key === 'p') {
      ev.preventDefault();
      humanPass();
    }
  });

  /* ---------- 棋盘指针 ---------- */

  function pointFromEvent(ev) {
    var rect = canvas.getBoundingClientRect();
    var x = ev.clientX - rect.left;
    var y = ev.clientY - rect.top;
    if (!view.cell) return -1;

    var gx = Math.round((x - view.pad) / view.cell);
    var gy = Math.round((y - view.pad) / view.cell);
    if (gx < 0 || gy < 0 || gx >= state.size || gy >= state.size) return -1;

    var cx = view.pad + gx * view.cell;
    var cy = view.pad + gy * view.cell;
    var distance = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
    if (distance > view.cell * 0.62) return -1;
    return gy * state.size + gx;
  }

  canvas.addEventListener('pointermove', function (ev) {
    if (ev.pointerType === 'touch') return;
    if (state.phase === 'finished') {
      if (ui.hover !== -1) { ui.hover = -1; requestDraw(); }
      return;
    }
    var idx = pointFromEvent(ev);
    if (idx !== ui.hover) {
      ui.hover = idx;
      requestDraw();
    }
  });

  canvas.addEventListener('pointerleave', function () {
    if (ui.hover !== -1) {
      ui.hover = -1;
      requestDraw();
    }
  });

  canvas.addEventListener('click', function (ev) {
    if (ui.modalOpen) return;
    var idx = pointFromEvent(ev);
    if (idx < 0) return;

    if (state.phase === 'scoring') {
      toggleDeadAt(idx);
      return;
    }
    if (state.phase !== 'playing') return;

    if (state.mode === 'ai' && state.turn !== state.playerColor) {
      showToast('等待电脑落子');
      return;
    }
    if (state.board[idx]) return;
    playStone(idx, false);
  });

  /* ---------- 声音 ---------- */

  var audioCtx = null;
  var noiseBuffer = null;

  function ensureAudio() {
    if (!state.sound) return;
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        audioCtx = new AC();
      } catch (err) {
        audioCtx = null;
        return;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () { /* ignore */ });
    }
  }

  function getNoiseBuffer() {
    if (noiseBuffer) return noiseBuffer;
    var length = Math.max(1, Math.floor(audioCtx.sampleRate * 0.09));
    noiseBuffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    var data = noiseBuffer.getChannelData(0);
    for (var i = 0; i < length; i++) {
      var decay = Math.pow(1 - i / length, 3.2);
      data[i] = (Math.random() * 2 - 1) * decay;
    }
    return noiseBuffer;
  }

  function stoneSound(color, captured) {
    if (!state.sound) return;
    ensureAudio();
    if (!audioCtx) return;

    var t = audioCtx.currentTime + 0.006;

    var src = audioCtx.createBufferSource();
    src.buffer = getNoiseBuffer();

    var band = audioCtx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = color === BLACK ? 1180 : 1520;
    band.Q.value = 0.9;

    var ng = audioCtx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.23, t + 0.006);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);

    src.connect(band);
    band.connect(ng);
    ng.connect(audioCtx.destination);
    src.start(t);
    src.stop(t + 0.09);

    var osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(color === BLACK ? 195 : 238, t);
    osc.frequency.exponentialRampToValueAtTime(105, t + 0.1);

    var og = audioCtx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.1, t + 0.008);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

    osc.connect(og);
    og.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.12);

    if (captured) {
      var t2 = t + 0.045;
      var osc2 = audioCtx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(150, t2);
      osc2.frequency.exponentialRampToValueAtTime(68, t2 + 0.13);

      var og2 = audioCtx.createGain();
      og2.gain.setValueAtTime(0.11, t2);
      og2.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.14);

      osc2.connect(og2);
      og2.connect(audioCtx.destination);
      osc2.start(t2);
      osc2.stop(t2 + 0.15);
    }
  }

  function tickSound() {
    if (!state.sound) return;
    ensureAudio();
    if (!audioCtx) return;
    var t = audioCtx.currentTime + 0.005;
    var osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.05);
    var gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.05, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  function updateSoundUI() {
    el.soundBtn.classList.toggle('is-muted', !state.sound);
    el.soundBtn.title = state.sound ? '声音：开' : '声音：关';
    el.soundBtn.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
  }

  document.addEventListener('pointerdown', function () {
    if (state.sound) ensureAudio();
  }, { passive: true });

  /* ---------- 棋盘绘制 ---------- */

  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function roundRectPath(g, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + radius, y);
    g.arcTo(x + w, y, x + w, y + h, radius);
    g.arcTo(x + w, y + h, x, y + h, radius);
    g.arcTo(x, y + h, x, y, radius);
    g.arcTo(x, y, x + w, y, radius);
    g.closePath();
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function resizeBoard() {
    var rect = canvas.getBoundingClientRect();
    var px = Math.max(1, Math.round(rect.width));
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    if (px === view.px && dpr === view.dpr && state.size === view.size && texture) return;

    view.px = px;
    view.dpr = dpr;
    view.size = state.size;
    view.pad = Math.max(19, px * 0.052);
    view.cell = (px - view.pad * 2) / (state.size - 1);

    canvas.width = Math.round(px * dpr);
    canvas.height = Math.round(px * dpr);

    buildSprites();
    buildTexture();
    requestDraw();
  }

  function buildSprites() {
    var r = Math.max(4, view.cell * 0.466);
    sprites.black = makeStoneSprite(BLACK, r);
    sprites.white = makeStoneSprite(WHITE, r);
  }

  function makeStoneSprite(color, r) {
    var pad = Math.max(3, r * 0.34);
    var cssSize = 2 * (r + pad);
    var dpr = view.dpr;
    var c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(cssSize * dpr));
    c.height = c.width;

    var g = c.getContext('2d');
    var scale = c.width / cssSize;
    g.setTransform(scale, 0, 0, scale, 0, 0);

    var cx = cssSize / 2;
    var cy = cssSize / 2;

    g.save();
    g.shadowColor = 'rgba(0,0,0,0.42)';
    g.shadowBlur = r * 0.5;
    g.shadowOffsetY = r * 0.12;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);

    var grad;
    if (color === BLACK) {
      grad = g.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.05, cx, cy, r * 1.05);
      grad.addColorStop(0, '#666d76');
      grad.addColorStop(0.22, '#41464d');
      grad.addColorStop(0.55, '#1e2125');
      grad.addColorStop(0.82, '#0c0d0f');
      grad.addColorStop(1, '#030405');
    } else {
      grad = g.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.05, cx, cy, r * 1.03);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.38, '#fbf6eb');
      grad.addColorStop(0.72, '#efe6d5');
      grad.addColorStop(0.9, '#ddcfb8');
      grad.addColorStop(1, '#c4b399');
    }
    g.fillStyle = grad;
    g.fill();
    g.restore();

    g.beginPath();
    g.arc(cx, cy, r * 0.975, 0, Math.PI * 2);
    g.strokeStyle = color === BLACK ? 'rgba(255,255,255,0.07)' : 'rgba(120,99,68,0.22)';
    g.lineWidth = Math.max(0.6, r * 0.035);
    g.stroke();

    g.beginPath();
    g.arc(cx, cy, r * 0.94, Math.PI * 0.12, Math.PI * 0.62);
    g.strokeStyle = color === BLACK ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.5)';
    g.lineWidth = Math.max(0.6, r * 0.05);
    g.stroke();

    g.beginPath();
    g.ellipse(cx - r * 0.34, cy - r * 0.38, r * 0.27, r * 0.15, -0.6, 0, Math.PI * 2);
    g.fillStyle = color === BLACK ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.9)';
    g.fill();

    g.beginPath();
    g.ellipse(cx - r * 0.38, cy - r * 0.41, r * 0.1, r * 0.055, -0.6, 0, Math.PI * 2);
    g.fillStyle = color === BLACK ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,1)';
    g.fill();

    return { canvas: c, size: cssSize, r: r };
  }

  function buildTexture() {
    if (!view.px) return;

    var n = state.size;
    var px = view.px;
    var dpr = view.dpr;
    var pad = view.pad;
    var cell = view.cell;

    var c = document.createElement('canvas');
    c.width = Math.round(px * dpr);
    c.height = Math.round(px * dpr);
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    var radius = Math.max(8, Math.min(16, px * 0.018));

    roundRectPath(g, 0.5, 0.5, px - 1, px - 1, radius);
    g.save();
    g.clip();

    var wood = g.createLinearGradient(0, 0, px * 0.78, px);
    wood.addColorStop(0, '#e9c98f');
    wood.addColorStop(0.36, '#e1b774');
    wood.addColorStop(0.7, '#d3a45e');
    wood.addColorStop(1, '#bf8943');
    g.fillStyle = wood;
    g.fillRect(0, 0, px, px);

    var rand = mulberry32(910 + n * 17 + Math.round(px));

    for (var i = 0; i < 76; i++) {
      var y = rand() * px;
      var amp = 1.5 + rand() * 6.5;
      g.beginPath();
      g.moveTo(-12, y);
      g.bezierCurveTo(px * 0.3, y + amp, px * 0.56, y - amp * 0.8, px + 12, y + (rand() - 0.5) * 8);
      g.strokeStyle = 'rgba(116,69,22,' + (0.016 + rand() * 0.034).toFixed(3) + ')';
      g.lineWidth = 0.6 + rand() * 1.2;
      g.stroke();
    }

    for (var j = 0; j < 34; j++) {
      var x0 = rand() * px;
      g.beginPath();
      g.moveTo(x0, -6);
      g.bezierCurveTo(x0 + 7, px * 0.3, x0 - 7, px * 0.62, x0 + 4, px + 6);
      g.strokeStyle = 'rgba(255,239,202,' + (0.009 + rand() * 0.018).toFixed(3) + ')';
      g.lineWidth = 0.5 + rand() * 0.8;
      g.stroke();
    }

    var sheen = g.createRadialGradient(px * 0.3, px * 0.2, 0, px * 0.42, px * 0.38, px * 0.86);
    sheen.addColorStop(0, 'rgba(255,241,208,0.2)');
    sheen.addColorStop(0.52, 'rgba(255,235,190,0.03)');
    sheen.addColorStop(1, 'rgba(90,49,12,0.15)');
    g.fillStyle = sheen;
    g.fillRect(0, 0, px, px);

    var last = pad + (n - 1) * cell;

    var fontSize = Math.max(8, Math.min(12.5, cell * 0.33));
    var edgeLabel = Math.max(pad * 0.42, fontSize * 0.82);
    g.font = '500 ' + fontSize.toFixed(1) + 'px "Iowan Old Style","Palatino Linotype","Songti SC",serif';
    g.fillStyle = 'rgba(80,51,20,0.64)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    for (var k = 0; k < n; k++) {
      var p = pad + k * cell;
      var letter = E.LETTERS.charAt(k);
      var number = String(n - k);
      g.fillText(letter, p, edgeLabel);
      g.fillText(letter, p, px - edgeLabel);
      g.fillText(number, edgeLabel, p);
      g.fillText(number, px - edgeLabel, p);
    }

    g.strokeStyle = 'rgba(72,45,17,0.7)';
    g.lineWidth = Math.max(0.8, px / 700);
    g.beginPath();
    for (var a = 0; a < n; a++) {
      var line = pad + a * cell;
      g.moveTo(pad, line);
      g.lineTo(last, line);
      g.moveTo(line, pad);
      g.lineTo(line, last);
    }
    g.stroke();

    var stars = E.starPoints(n);
    g.fillStyle = 'rgba(62,39,13,0.88)';
    for (var s = 0; s < stars.length; s++) {
      var sx = pad + stars[s][0] * cell;
      var sy = pad + stars[s][1] * cell;
      g.beginPath();
      g.arc(sx, sy, Math.max(2.1, cell * 0.088), 0, Math.PI * 2);
      g.fill();
    }

    g.restore();

    roundRectPath(g, 0.75, 0.75, px - 1.5, px - 1.5, radius);
    g.strokeStyle = 'rgba(58,34,9,0.35)';
    g.lineWidth = 1;
    g.stroke();

    texture = c;
  }

  function drawStoneSprite(x, y, color, alpha, scale) {
    var sp = color === BLACK ? sprites.black : sprites.white;
    if (!sp) return;
    var size = sp.size * (scale || 1);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.drawImage(sp.canvas, x - size / 2, y - size / 2, size, size);
    ctx.globalAlpha = 1;
  }

  function drawTerritory() {
    if (!state.score) return;
    var owner = state.score.owner;
    var n = state.size;
    var cell = view.cell;
    var side = Math.max(3, Math.min(6.5, cell * 0.14));

    for (var i = 0; i < state.board.length; i++) {
      if (state.board[i] !== 0) continue;
      var who = owner[i];
      if (!who) continue;
      var x = view.pad + (i % n) * cell;
      var y = view.pad + ((i / n) | 0) * cell;

      if (who === BLACK) {
        ctx.fillStyle = 'rgba(27,29,33,0.8)';
        ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      } else {
        ctx.fillStyle = 'rgba(246,239,225,0.88)';
        ctx.strokeStyle = 'rgba(92,63,29,0.28)';
      }
      ctx.fillRect(x - side / 2, y - side / 2, side, side);
      ctx.lineWidth = 1;
      ctx.strokeRect(x - side / 2, y - side / 2, side, side);
    }
  }

  function drawDeadMarks() {
    if (!state.dead.size) return;
    var n = state.size;
    var cell = view.cell;
    ctx.save();
    ctx.strokeStyle = 'rgba(203,88,70,0.92)';
    ctx.lineWidth = Math.max(1.2, cell * 0.055);
    ctx.lineCap = 'round';
    state.dead.forEach(function (idx) {
      if (!state.board[idx]) return;
      var x = view.pad + (idx % n) * cell;
      var y = view.pad + ((idx / n) | 0) * cell;
      var r = cell * 0.21;
      ctx.beginPath();
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r);
      ctx.lineTo(x - r, y + r);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawHover() {
    var idx = ui.hover;
    if (idx < 0) return;
    var n = state.size;
    var cell = view.cell;
    var x = view.pad + (idx % n) * cell;
    var y = view.pad + ((idx / n) | 0) * cell;

    if (state.phase === 'scoring') {
      if (!state.board[idx]) return;
      var group = E.groupInfo(state.board, n, idx);
      if (!group) return;
      ctx.save();
      ctx.strokeStyle = 'rgba(238,203,150,0.8)';
      ctx.lineWidth = Math.max(1.1, cell * 0.04);
      for (var i = 0; i < group.stones.length; i++) {
        var s = group.stones[i];
        var sx = view.pad + (s % n) * cell;
        var sy = view.pad + ((s / n) | 0) * cell;
        ctx.beginPath();
        ctx.arc(sx, sy, cell * 0.44, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (state.phase !== 'playing') return;
    if (state.mode === 'ai' && state.turn !== state.playerColor) return;
    if (state.board[idx]) return;

    var sim = E.simulateMove(state.board, n, idx, state.turn, state.koPoint);
    var illegal = !sim.ok;
    if (!illegal) {
      illegal = state.positions.has(E.hashPosition(sim.board, 3 - state.turn));
    }

    if (illegal) {
      var r = cell * 0.17;
      ctx.save();
      ctx.strokeStyle = 'rgba(209,106,90,0.75)';
      ctx.lineWidth = Math.max(1.1, cell * 0.035);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r);
      ctx.lineTo(x - r, y + r);
      ctx.stroke();
      ctx.restore();
      return;
    }

    drawStoneSprite(x, y, state.turn, 0.42, 1);
  }

  function draw() {
    ui.raf = null;
    if (!view.px) return;
    if (!texture) buildTexture();
    if (!texture) return;

    var px = view.px;
    var n = state.size;
    var cell = view.cell;

    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, px, px);
    ctx.drawImage(texture, 0, 0, px, px);

    if (state.score && (state.phase === 'scoring' || state.phase === 'finished')) {
      drawTerritory();
    }

    var anim = ui.anim;
    var animT = 1;
    if (anim) {
      animT = Math.min(1, (performance.now() - anim.start) / 170);
      if (animT >= 1) {
        ui.anim = null;
        anim = null;
      } else {
        animT = easeOutCubic(animT);
      }
    }

    for (var i = 0; i < state.board.length; i++) {
      var v = state.board[i];
      if (!v) continue;
      var x = view.pad + (i % n) * cell;
      var y = view.pad + ((i / n) | 0) * cell;
      var alpha = state.dead.has(i) ? 0.27 : 1;
      var scale = 1;
      if (anim && anim.idx === i) {
        scale = 1.24 - 0.24 * animT;
        alpha *= 0.35 + 0.65 * animT;
      }
      drawStoneSprite(x, y, v, alpha, scale);
    }

    if (state.dead.size && (state.phase === 'scoring' || state.phase === 'finished')) {
      drawDeadMarks();
    }

    if (
      !anim &&
      state.phase === 'playing' &&
      state.lastMove >= 0 &&
      state.board[state.lastMove]
    ) {
      var lx = view.pad + (state.lastMove % n) * cell;
      var ly = view.pad + ((state.lastMove / n) | 0) * cell;
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(2.2, cell * 0.125), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(196,82,62,0.92)';
      ctx.fill();
    }

    if (state.phase === 'playing' && ui.recommendations.length) {
      var bestPrior = ui.recommendations[0].prior;
      ui.recommendations.forEach(function (move) {
        var x = view.pad + (move.idx % n) * cell;
        var y = view.pad + Math.floor(move.idx / n) * cell;
        ctx.beginPath();
        ctx.arc(x, y, cell * .18, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(16, 127, 67, ' + (.32 + .62 * move.prior / bestPrior) + ')';
        ctx.fill();
        ctx.strokeStyle = '#fff8e3';
        ctx.lineWidth = Math.max(1, cell * .033);
        ctx.stroke();
      });
    }

    drawHover();

    if (ui.anim) requestDraw();
  }

  function requestDraw() {
    if (ui.raf != null) return;
    ui.raf = requestAnimationFrame(draw);
  }

  /* ---------- 窗口尺寸 ---------- */

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(function () {
      resizeBoard();
    }).observe(canvas);
  }
  window.addEventListener('resize', resizeBoard);
  window.addEventListener('scroll', function () {
    if (ui.hover !== -1) {
      ui.hover = -1;
      requestDraw();
    }
  }, { passive: true });

  /* ---------- 启动 ---------- */

  renderSettings();
  updateSoundUI();
  newGame();
})();
