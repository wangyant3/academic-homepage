/*!
 * 弈 · 围棋 — 规则与 AI 引擎
 * 纯 JavaScript，无依赖。可在浏览器或 Node 中运行。
 */
(function (root) {
  'use strict';

  var BLACK = 1;
  var WHITE = 2;
  var EMPTY = 0;
  var LETTERS = 'ABCDEFGHJKLMNOPQRST';
  var KOMI = 7.5;

  var neighborCache = Object.create(null);

  /* ---------- 基础工具 ---------- */

  function getNeighbors(size) {
    var cached = neighborCache[size];
    if (cached) return cached;
    var n = size * size;
    var list = new Array(n);
    for (var i = 0; i < n; i++) {
      var x = i % size;
      var y = (i / size) | 0;
      var arr = [];
      if (x > 0) arr.push(i - 1);
      if (x < size - 1) arr.push(i + 1);
      if (y > 0) arr.push(i - size);
      if (y < size - 1) arr.push(i + size);
      list[i] = arr;
    }
    neighborCache[size] = list;
    return list;
  }

  function createBoard(size) {
    return new Int8Array(size * size);
  }

  function coordName(size, idx) {
    var x = idx % size;
    var y = (idx / size) | 0;
    return LETTERS.charAt(x) + String(size - y);
  }

  function starPoints(size) {
    var pts = size === 19 ? [3, 9, 15] : size === 13 ? [3, 6, 9] : [2, 4, 6];
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      for (var j = 0; j < pts.length; j++) {
        out.push([pts[j], pts[i]]);
      }
    }
    return out;
  }

  /* ---------- 棋块 / 落子 ---------- */

  function groupInfo(board, size, start) {
    var color = board[start];
    if (color === EMPTY) return null;
    var nbs = getNeighbors(size);
    var n = size * size;
    var seen = new Uint8Array(n);
    var libSeen = new Uint8Array(n);
    var stack = [start];
    var stones = [];
    var liberties = 0;
    seen[start] = 1;
    while (stack.length) {
      var p = stack.pop();
      stones.push(p);
      var adj = nbs[p];
      for (var k = 0; k < adj.length; k++) {
        var q = adj[k];
        var v = board[q];
        if (v === EMPTY) {
          if (!libSeen[q]) {
            libSeen[q] = 1;
            liberties++;
          }
        } else if (v === color && !seen[q]) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    return { color: color, stones: stones, liberties: liberties };
  }

  /**
   * 试下一手。不检查全局同形，只检查占位、打劫与自杀。
   */
  function simulateMove(board, size, idx, color, koPoint) {
    if (idx < 0 || idx >= board.length) return { ok: false, reason: 'outside' };
    if (board[idx] !== EMPTY) return { ok: false, reason: 'occupied' };
    if (idx === koPoint) return { ok: false, reason: 'ko' };

    var nbs = getNeighbors(size);
    var next = board.slice();
    var opp = 3 - color;
    next[idx] = color;

    var captured = 0;
    var removed = [];
    var around = nbs[idx];
    for (var i = 0; i < around.length; i++) {
      var q = around[i];
      if (next[q] !== opp) continue;
      var g = groupInfo(next, size, q);
      if (g && g.liberties === 0) {
        for (var k = 0; k < g.stones.length; k++) {
          next[g.stones[k]] = EMPTY;
          removed.push(g.stones[k]);
        }
        captured += g.stones.length;
      }
    }

    var own = groupInfo(next, size, idx);
    if (!own || own.liberties === 0) {
      return { ok: false, reason: 'suicide' };
    }

    var nextKo = -1;
    if (captured === 1 && own.stones.length === 1 && own.liberties === 1) {
      nextKo = removed[0];
    }

    return {
      ok: true,
      board: next,
      captured: captured,
      removed: removed,
      own: own,
      koPoint: nextKo
    };
  }

  /**
   * 局面指纹。包含下一手执棋方，用于“全局同形”判断。
   */
  function hashPosition(board, turn) {
    var h = 2166136261 >>> 0;
    h ^= turn;
    h = Math.imul(h, 16777619) >>> 0;
    for (var i = 0; i < board.length; i++) {
      h ^= board[i];
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  /* ---------- 终局数子（中国规则） ---------- */

  function scorePosition(board, size, deadSet, komi) {
    if (komi == null) komi = KOMI;
    var n = size * size;
    var nbs = getNeighbors(size);
    var b = board.slice();

    if (deadSet && deadSet.size) {
      deadSet.forEach(function (idx) {
        if (idx >= 0 && idx < n) b[idx] = EMPTY;
      });
    }

    var blackStones = 0;
    var whiteStones = 0;
    for (var i = 0; i < n; i++) {
      if (b[i] === BLACK) blackStones++;
      else if (b[i] === WHITE) whiteStones++;
    }

    var visited = new Uint8Array(n);
    var owner = new Int8Array(n); // 0 无主 / 1 黑地 / 2 白地
    var blackTerritory = 0;
    var whiteTerritory = 0;
    var neutral = 0;
    var stack = new Int32Array(n);

    for (var s = 0; s < n; s++) {
      if (b[s] !== EMPTY || visited[s]) continue;
      var top = 0;
      var region = [];
      var bordersBlack = false;
      var bordersWhite = false;
      stack[top++] = s;
      visited[s] = 1;
      while (top > 0) {
        var p = stack[--top];
        region.push(p);
        var adj = nbs[p];
        for (var k = 0; k < adj.length; k++) {
          var q = adj[k];
          var v = b[q];
          if (v === EMPTY) {
            if (!visited[q]) {
              visited[q] = 1;
              stack[top++] = q;
            }
          } else if (v === BLACK) {
            bordersBlack = true;
          } else if (v === WHITE) {
            bordersWhite = true;
          }
        }
      }

      if (bordersBlack && !bordersWhite) {
        blackTerritory += region.length;
        for (var r = 0; r < region.length; r++) owner[region[r]] = BLACK;
      } else if (bordersWhite && !bordersBlack) {
        whiteTerritory += region.length;
        for (var r2 = 0; r2 < region.length; r2++) owner[region[r2]] = WHITE;
      } else {
        neutral += region.length;
      }
    }

    var blackTotal = blackStones + blackTerritory;
    var whiteTotal = whiteStones + whiteTerritory + komi;
    var winner = 0;
    if (blackTotal > whiteTotal) winner = BLACK;
    else if (whiteTotal > blackTotal) winner = WHITE;

    return {
      komi: komi,
      blackStones: blackStones,
      whiteStones: whiteStones,
      blackTerritory: blackTerritory,
      whiteTerritory: whiteTerritory,
      neutral: neutral,
      blackTotal: blackTotal,
      whiteTotal: whiteTotal,
      winner: winner,
      diff: Math.abs(blackTotal - whiteTotal),
      owner: owner
    };
  }

  /* ---------- 本地 AI ---------- */

  var LEVELS = {
    easy: { noise: 13, passThreshold: 2, save: 6, attack: 0.8, lookahead: false },
    normal: { noise: 5.5, passThreshold: 0.5, save: 9, attack: 1, lookahead: false },
    strong: { noise: 1.6, passThreshold: 0.2, save: 11, attack: 1.15, lookahead: true }
  };

  function isTrueEye(board, size, idx, color) {
    if (board[idx] !== EMPTY) return false;
    var nbs = getNeighbors(size)[idx];
    for (var i = 0; i < nbs.length; i++) {
      if (board[nbs[i]] !== color) return false;
    }
    var x = idx % size;
    var y = (idx / size) | 0;
    var total = 0;
    var own = 0;
    for (var dy = -1; dy <= 1; dy += 2) {
      for (var dx = -1; dx <= 1; dx += 2) {
        var nx = x + dx;
        var ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        total++;
        if (board[ny * size + nx] === color) own++;
      }
    }
    var allowedMissing = total >= 4 ? 1 : 0;
    return total - own <= allowedMissing;
  }

  function distanceToStones(board, size) {
    var n = size * size;
    var dist = new Int16Array(n);
    dist.fill(-1);
    var queue = new Int32Array(n);
    var head = 0;
    var tail = 0;
    var nbs = getNeighbors(size);
    for (var i = 0; i < n; i++) {
      if (board[i] !== EMPTY) {
        dist[i] = 0;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      var p = queue[head++];
      var d = dist[p] + 1;
      var adj = nbs[p];
      for (var k = 0; k < adj.length; k++) {
        var q = adj[k];
        if (dist[q] === -1) {
          dist[q] = d;
          queue[tail++] = q;
        }
      }
    }
    return dist;
  }

  function enclosedBy(board, size, idx, color, range) {
    var x = idx % size;
    var y = (idx / size) | 0;
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (var d = 0; d < 4; d++) {
      var dx = dirs[d][0];
      var dy = dirs[d][1];
      var walled = false;
      for (var step = 1; step <= range; step++) {
        var nx = x + dx * step;
        var ny = y + dy * step;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) {
          walled = true;
          break;
        }
        var v = board[ny * size + nx];
        if (v === color) {
          walled = true;
          break;
        }
        if (v !== EMPTY) return false;
      }
      if (!walled) return false;
    }
    return true;
  }

  function atariTable(board, size, color) {
    var n = size * size;
    var mark = new Int16Array(n);
    var sizes = [0];
    var visited = new Uint8Array(n);
    for (var i = 0; i < n; i++) {
      if (board[i] !== color || visited[i]) continue;
      var g = groupInfo(board, size, i);
      for (var k = 0; k < g.stones.length; k++) visited[g.stones[k]] = 1;
      if (g.liberties === 1) {
        var id = sizes.length;
        sizes.push(g.stones.length);
        for (var k2 = 0; k2 < g.stones.length; k2++) mark[g.stones[k]] = id;
      }
    }
    return { mark: mark, sizes: sizes };
  }

  function chooseAIMove(board, size, color, koPoint, positions, options) {
    options = options || {};
    var level = LEVELS[options.level] || LEVELS.normal;
    var n = size * size;
    var nbs = getNeighbors(size);
    var opp = 3 - color;
    var dist = distanceToStones(board, size);
    var atari = atariTable(board, size, color);
    var empties = 0;
    for (var e = 0; e < n; e++) if (board[e] === EMPTY) empties++;
    if (empties === 0) return { idx: -1, score: 0, pass: true };

    var early = empties > n * 0.68;
    var starSet = Object.create(null);
    var stars = starPoints(size);
    for (var sp = 0; sp < stars.length; sp++) {
      starSet[stars[sp][1] * size + stars[sp][0]] = true;
    }

    function hasPosition(hash) {
      if (!positions) return false;
      if (typeof positions.has === 'function') return positions.has(hash);
      return positions.indexOf(hash) !== -1;
    }

    var scored = [];

    for (var idx = 0; idx < n; idx++) {
      if (board[idx] !== EMPTY) continue;
      if (isTrueEye(board, size, idx, color)) continue;

      var ownAdj = 0;
      var oppAdj = 0;
      var around = nbs[idx];
      var saved = 0;
      var savedIds = null;
      for (var a = 0; a < around.length; a++) {
        var q = around[a];
        var v = board[q];
        if (v === color) {
          ownAdj++;
          var aid = atari.mark[q];
          if (aid) {
            if (!savedIds) savedIds = Object.create(null);
            if (!savedIds[aid]) {
              savedIds[aid] = 1;
              saved += atari.sizes[aid];
            }
          }
        } else if (v === opp) {
          oppAdj++;
        }
      }

      var sim = simulateMove(board, size, idx, color, koPoint);
      if (!sim.ok) continue;

      var s = 0;

      // 提子
      if (sim.captured > 0) s += 12 + 8 * sim.captured;

      // 自身棋块与气
      var ownSize = sim.own.stones.length;
      var libs = sim.own.liberties;
      if (libs === 1) {
        s -= 16 + 9 * ownSize;
      } else {
        s += Math.min(libs, 6) * 1.6;
      }

      // 救回被打吃的己方棋块
      if (saved > 0 && libs > 1) {
        s += level.save * Math.min(saved, 14);
      }

      // 紧对方的气 / 打吃
      var atariStones = 0;
      var seenOppGroups = null;
      for (var b2 = 0; b2 < around.length; b2++) {
        var oq = around[b2];
        if (sim.board[oq] !== opp) continue;
        var og = groupInfo(sim.board, size, oq);
        if (!og || og.liberties !== 1) continue;
        if (!seenOppGroups) seenOppGroups = Object.create(null);
        if (!seenOppGroups[og.stones[0]]) {
          seenOppGroups[og.stones[0]] = 1;
          atariStones += og.stones.length;
        }
      }
      if (atariStones > 0) {
        s += level.attack * Math.min(atariStones, 12) * 2.2;
      }

      // 连接与接触
      s += ownAdj * 2.1 + oppAdj * 2.5;
      if (ownAdj >= 2) s += 3.5;

      // 确认地域：别在已成空的地方填子
      var selfEnclosed = enclosedBy(board, size, idx, color, 3);
      var oppEnclosed = !selfEnclosed && enclosedBy(board, size, idx, opp, 3);

      // 局部性：靠近已有棋子
      if (!selfEnclosed && !oppEnclosed) {
        var d = dist[idx];
        if (d === 1) s += 4.5;
        else if (d === 2) s += 3.4;
        else if (d === 3) s += 1.8;
      }

      var x = idx % size;
      var y = (idx / size) | 0;
      var line = Math.min(x + 1, y + 1, size - x, size - y);

      if (early && ownAdj + oppAdj === 0) {
        if (line === 3) s += 7;
        else if (line === 4) s += 6;
        else if (line === 5) s += 2;
        else if (line === 2) s += 1;
        else if (line === 1) s -= 9;
        if (starSet[idx]) s += 4;
      } else {
        if (line === 1) s -= 8;
        else if (line === 2) s -= 2;
      }

      // 不往自己/对方的确定地域里填子
      if (selfEnclosed) s -= 30;
      if (oppEnclosed) s -= 20;

      // 对方真眼
      if (isTrueEye(board, size, idx, opp)) s -= 35;

      // 强档额外看一眼：对方是否能在下一手直接提掉这块棋
      if (level.lookahead && libs === 2) {
        var escape = 0;
        for (var lq = 0; lq < around.length; lq++) {
          var lpoint = around[lq];
          if (sim.board[lpoint] !== EMPTY) continue;
          var counter = simulateMove(sim.board, size, lpoint, opp, -1);
          if (counter.ok && counter.captured > 0) {
            escape += counter.captured;
          }
        }
        if (escape > 0) s -= 10 + 7 * escape;
      }

      // 轻微随机，避免每局完全一样
      s += (Math.random() * 2 - 1) * level.noise;

      scored.push({ idx: idx, score: s });
    }

    if (scored.length === 0) return { idx: -1, score: 0, pass: true };

    scored.sort(function (a2, b3) { return b3.score - a2.score; });

    var limit = Math.min(scored.length, 6);
    for (var c = 0; c < limit; c++) {
      var cand = scored[c];
      var again = simulateMove(board, size, cand.idx, color, koPoint);
      if (!again.ok) continue;
      var hash = hashPosition(again.board, opp);
      if (hasPosition(hash)) continue;
      if (cand.score < level.passThreshold) break;
      return { idx: cand.idx, score: cand.score, pass: false };
    }

    // 极端情况下（前几手全是同形），退而求其次找最高分的合法点
    for (var tail = limit; tail < scored.length; tail++) {
      var c2 = scored[tail];
      if (c2.score < level.passThreshold) break;
      var sim2 = simulateMove(board, size, c2.idx, color, koPoint);
      if (!sim2.ok) continue;
      if (hasPosition(hashPosition(sim2.board, opp))) continue;
      return { idx: c2.idx, score: c2.score, pass: false };
    }

    return { idx: -1, score: scored[0].score, pass: true };
  }

  var api = {
    BLACK: BLACK,
    WHITE: WHITE,
    EMPTY: EMPTY,
    KOMI: KOMI,
    LETTERS: LETTERS,
    getNeighbors: getNeighbors,
    createBoard: createBoard,
    coordName: coordName,
    starPoints: starPoints,
    groupInfo: groupInfo,
    simulateMove: simulateMove,
    hashPosition: hashPosition,
    scorePosition: scorePosition,
    chooseAIMove: chooseAIMove
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.GoEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
