// Iron Borders - the larger maps. Desert Crossing is in config.js.
// Only plain arithmetic here (no sine or cosine), so every device builds the same map.
(function () {
  'use strict';
  const IB = window.IB, T = IB.T, noise = IB.noise, hash = IB.hash;

  // Turn every pocket that cannot be reached from the first base into rock
  function seal(W, H, t, s) {
    const seen = new Uint8Array(W * H), q = [s.y * W + s.x];
    seen[q[0]] = 1;
    while (q.length) {
      const c = q.pop(), x = c % W, y = (c / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[k] || IB.BLOCKED[t[k]]) continue;
        seen[k] = 1; q.push(k);
      }
    }
    for (let i = 0; i < t.length; i++) if (!seen[i] && !IB.BLOCKED[t[i]]) t[i] = T.ROCK;
  }
  const near = (list, x, y, m) => list.some(d => x > d.x - 1 - m && x < d.x + 3 + m && y > d.y - 1 - m && y < d.y + 2 + m);

  // Map 2: Frozen River, 4 players. One corner is designed and mirrored to the other three.
  function frozenRiver() {
    const W = 104, H = 80, t = new Uint8Array(W * H);
    const q = [{ x: 24, y: 12, amt: 20000 }, { x: 33, y: 28, amt: 14000 }, { x: 44, y: 8, amt: 14000 }];
    const oil = [{ x: 44, y: 20 }];
    const rocks = [[7, 27, 5, 3], [23, 22, 3.6, 3], [40, 24, 3, 3], [46, 29, 2.6, 3], [21, 33, 4.4, 2], [34, 4, 4, 2.4]];
    const cell = (x, y) => {
      const n = noise(x / 3.1, y / 3.1, 17), river = 39.5 - y, half = 2.9 + noise(x / 5, 0, 18) * 1.6;
      if (x >= 48 && river < 5.2) return T.BRIDGE;
      if (river < half) return x >= 27 && x <= 32 ? T.FORD : x >= 6 && x <= 11 ? T.FORD : T.WATER;
      const edge = Math.min(x, y);
      if (edge < 1 || edge < 2.4 * n) return T.ROCK;
      const dx = x - 14, dy = y - 14;
      if (dx * dx + dy * dy > 130 && river > half + 2 && !near(q, x, y, 3) && !near(oil, x, y, 2)) {
        for (const [cx, cy, rx, ry] of rocks) { const a = (x - cx) / rx, b = (y - cy) / ry; if (a * a + b * b < 1 + (n - 0.5) * 0.9) return T.ROCK; }
      }
      const roadY = 16.5 + (noise(x / 9, 0, 13) - 0.5) * 5;
      if ((x > 12 && x < 51 && Math.abs(y - roadY) < 1.3) || (x > 49 && y > roadY - 1)) return T.ROAD;
      return T.SAND;
    };
    for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) {
      const v = cell(x, y);
      t[y * W + x] = t[y * W + W - 1 - x] = t[(H - 1 - y) * W + x] = t[(H - 1 - y) * W + W - 1 - x] = v;
    }
    const depots = [];
    q.forEach(d => [0, 1].forEach(i => [0, 1].forEach(j => depots.push({ x: i ? W - d.x - 3 : d.x, y: j ? H - d.y - 2 : d.y, w: 3, h: 2, amt: d.amt }))));
    const derricks = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => ({ x: i ? W - oil[0].x - 2 : oil[0].x, y: j ? H - oil[0].y - 2 : oil[0].y }));
    // Clockwise, so neighbours in the list are neighbours on the map
    const starts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => ({ x: i ? W - 15 : 14, y: j ? H - 15 : 14, hq: { x: i ? W - 16 : 12, y: j ? H - 16 : 13 } }));
    seal(W, H, t, starts[0]);
    return { id: 'frozen', name: 'Frozen River', theme: 'snow', bridgeV: true, W, H, t, starts, depots, derricks, pw: W * IB.TILE, ph: H * IB.TILE };
  }

  // Map 3: Ruined City, 5 players on a ring around a rich center
  function ruinedCity() {
    const W = 112, H = 112, C = 55.5, t = new Uint8Array(W * H);
    const axis = [[0, -1], [0.95106, -0.30902], [0.58779, 0.80902], [-0.58779, 0.80902], [-0.95106, -0.30902]];
    const at = (x, y, amt) => ({ x: Math.round(x) - 1, y: Math.round(y) - 1, w: 3, h: 2, amt });
    const starts = axis.map(([a, b]) => { const x = Math.round(C + a * 42), y = Math.round(C + b * 42); return { x, y, hq: { x: x - 2, y: y - 1 } }; });
    const depots = [];
    // The first depot is always 7 tiles from the headquarters, on one of its four sides
    [[11, 1], [0, 10], [-10, 1], [-10, 1], [0, -9]].forEach(([dx, dy], i) => depots.push({ x: starts[i].hq.x + dx, y: starts[i].hq.y + dy, w: 3, h: 2, amt: 20000 }));
    axis.forEach(([a, b]) => depots.push(at(C - a * 34, C - b * 34, 14000))); // halfway between two bases
    axis.forEach(([a, b]) => depots.push(at(C + a * 10, C + b * 10, 25000)));
    const derricks = axis.map(([a, b]) => ({ x: Math.round(C + a * 23) - 1, y: Math.round(C + b * 23) - 1 }));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const n = noise(x / 3.1, y / 3.1, 27), edge = Math.min(x, y, W - 1 - x, H - 1 - y), r = (x - C) * (x - C) + (y - C) * (y - C);
      let v = T.ROAD;
      if (edge < 1 || edge < 2.3 * n) v = T.ROCK;
      else if (r < 270 || near(depots, x, y, 3) || near(derricks, x, y, 1.5) || starts.some(s => (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y) < 165)) v = T.SAND;
      else {
        const gx = (x + 6) % 12, gy = (y + 6) % 12; // 5 tiles of street, then 7 tiles of houses
        if (gx >= 5 && gy >= 5) v = hash((x + 6 - gx) / 12, (y + 6 - gy) / 12, 28) < 0.16 || n > 0.76 ? T.SAND : T.ROCK;
      }
      t[y * W + x] = v;
    }
    seal(W, H, t, starts[0]);
    return { id: 'city', name: 'Ruined City', theme: 'city', W, H, t, starts, depots, derricks, pw: W * IB.TILE, ph: H * IB.TILE };
  }

  const made = {}, once = (id, f) => () => made[id] || (made[id] = f()); // maps are never changed after creation
  IB.MAPS = { desert: once('desert', IB.MAPS.desert), frozen: once('frozen', frozenRiver), city: once('city', ruinedCity) };
})();
