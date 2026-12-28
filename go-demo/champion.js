(function () {
  "use strict";
  const E = window.GoEngine;
  const size = 9;
  const points = size * size;
  let ready;
  let queue = Promise.resolve();

  function decode(value) {
    const raw = atob(value);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  function load() {
    if (!ready) {
      ready = (async () => {
        const source = new Blob([window.GoOrtSource], {type: "text/javascript"});
        const moduleUrl = URL.createObjectURL(source);
        const ort = await import(moduleUrl);
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.wasmBinary = decode(window.GoWasmBase64);
        const session = await ort.InferenceSession.create(decode(window.GoChampionBase64), {
          executionProviders: ["wasm"]
        });
        URL.revokeObjectURL(moduleUrl);
        return {ort, session};
      })();
    }
    return ready;
  }

  function position(board, player, ko, passes, earlier, previous) {
    return {board, player, ko, passes, earlier: earlier.slice(-7), previous};
  }

  function features(state) {
    const input = new Float32Array(19 * points);
    const boards = state.earlier.concat([state.board]);
    const start = 8 - boards.length;
    boards.forEach((board, i) => {
      const offset = (start + i) * 2 * points;
      board.forEach((color, point) => {
        if (color) input[offset + (color - 1) * points + point] = 1;
      });
    });
    if (state.player === E.BLACK) input.fill(1, 16 * points, 17 * points);
    if (state.ko >= 0) input[17 * points + state.ko] = 1;
    if (state.passes) input.fill(1, 18 * points);
    return input;
  }

  async function infer(state) {
    const {ort, session} = await load();
    const result = await session.run({position: new ort.Tensor("float32", features(state), [1, 19, 9, 9])});
    const policy = Array.from(result.policy.data);
    const value = result.value.data[0];
    result.policy.dispose();
    result.value.dispose();
    return {policy, value};
  }

  function legal(state) {
    const color = 3 - state.player;
    const moves = [];
    const earlier = state.earlier.concat([state.board]);
    for (let idx = 0; idx < points; idx++) {
      if (state.board[idx] !== E.EMPTY) continue;
      const result = E.simulateMove(state.board, size, idx, state.player, state.ko);
      if (!result.ok) continue;
      const key = E.hashPosition(result.board, color);
      if (state.previous.has(key)) continue;
      const previous = new Set(state.previous);
      previous.add(key);
      moves.push({idx, state: position(result.board, color, result.koPoint, 0, earlier, previous)});
    }
    moves.push({idx: -1, state: position(state.board, color, -1, state.passes + 1, earlier, state.previous)});
    return moves;
  }

  function probabilities(choices, logits) {
    const scores = choices.map(move => logits[move.idx < 0 ? points : move.idx]);
    const maximum = Math.max(...scores);
    const weights = scores.map(score => Math.exp(score - maximum));
    const normalizer = weights.reduce((sum, weight) => sum + weight, 0);
    return choices.map((move, i) => ({...move, prior: weights[i] / normalizer}));
  }

  function serialize(task) {
    const job = queue.then(task);
    queue = job.catch(() => {});
    return job;
  }

  function recommend(state, active) {
    return serialize(async () => {
      if (!active()) return [];
      const result = await infer(state);
      return probabilities(legal(state), result.policy)
        .sort((a, b) => b.prior - a.prior)
        .slice(0, 6)
        .map(({idx, prior}) => ({idx, prior}));
    });
  }

  function node(move) {
    return {...move, children: null, visits: 0, total: 0};
  }

  async function expand(current) {
    if (current.state.passes >= 2) {
      const score = E.scorePosition(current.state.board, size, new Set(), E.KOMI);
      const margin = score.blackTotal - score.whiteTotal;
      const perspective = current.state.player === E.BLACK ? 1 : -1;
      return Math.max(-1, Math.min(1, perspective * margin / 20));
    }
    const prediction = await infer(current.state);
    current.children = probabilities(legal(current.state), prediction.policy).map(node);
    return prediction.value;
  }

  function select(parent) {
    const weight = 1.35 * Math.sqrt(parent.visits + 1);
    let best = parent.children[0];
    let bestScore = -Infinity;
    for (const child of parent.children) {
      const value = child.visits ? -child.total / child.visits : 0;
      const score = value + weight * child.prior / (1 + child.visits);
      if (score > bestScore) {
        best = child;
        bestScore = score;
      }
    }
    return best;
  }

  function search(state, simulations, active) {
    return serialize(async () => {
      if (!active()) return null;
      const root = node({state});
      await expand(root);
      for (let i = 0; i < simulations; i++) {
        if (!active()) return null;
        let current = root;
        const path = [root];
        while (current.children) {
          current = select(current);
          path.push(current);
        }
        let value = await expand(current);
        for (let j = path.length - 1; j >= 0; j--) {
          path[j].visits += 1;
          path[j].total += value;
          value = -value;
        }
        if (i % 3 === 2) await new Promise(resolve => setTimeout(resolve, 0));
      }
      return root;
    });
  }

  async function choose(state, simulations, active) {
    const root = await search(state, simulations, active);
    return root ? root.children.sort((a, b) => b.visits - a.visits || b.prior - a.prior)[0] : null;
  }

  window.GoChampion = {position, infer, recommend, search, choose};
})();
