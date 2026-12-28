// Iron Borders - pixel art for buildings and supply depots, painted by code.
// Buildings are seen from above with their front walls visible, like in the classic strategy games.
(function () {
  'use strict';
  const IB = window.IB, TS = IB.TILE, TOP = 30, SIDE = 8;
  const INK = '#17120f';
  const shade = (h, m) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * m))).toString(16).padStart(2, '0')).join('');

  function painter(w, h) {
    const c = IB.canvas(w * TS + SIDE * 2, h * TS + TOP + SIDE), g = c.getContext('2d');
    g.translate(SIDE, TOP);
    const R = (x, y, a, b, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(a), Math.round(b)); };
    const P = {
      c, R,
      slab(x, y, a, b) { // concrete base
        R(x, y, a, b, '#7d7567'); R(x + 1, y + 1, a - 2, b - 2, '#a0968a'); R(x + 1, y + 1, a - 2, 1, '#b9afa1'); R(x + 1, y + 1, 1, b - 2, '#b9afa1');
        for (let i = 16; i < a; i += 16) R(x + i, y + 1, 1, b - 2, '#8f8578');
        for (let j = 16; j < b; j += 16) R(x + 1, y + j, a - 2, 1, '#8f8578');
        for (let i = 0; i < a * b / 60; i++) R(x + 2 + IB.hash(i, a, 71) * (a - 4), y + 2 + IB.hash(i, b, 72) * (b - 4), 1, 1, IB.hash(i, 1, 73) > 0.5 ? '#8f8578' : '#aea497');
      },
      // x, y, width, depth on the ground; h is how tall it stands
      box(x, y, a, d, h, roof, wall) {
        R(x + a, y + d - h * 0.4 - 2, h * 0.45 + 1, h * 0.4 + 2, 'rgba(20,12,8,.32)'); R(x + a, y - h * 0.4 + 3, h * 0.45 + 1, d, 'rgba(20,12,8,.32)');
        R(x - 1, y - h - 1, a + 2, d + h + 2, INK);
        R(x, y + d - h, a, h, wall); R(x, y + d - h, a, 1, shade(wall, 0.72)); R(x, y + d - 2, a, 2, shade(wall, 0.72));
        for (let i = 7; i < a - 2; i += 8) R(x + i, y + d - h + 1, 1, h - 3, shade(wall, 0.86));
        R(x, y - h, a, d, roof); R(x, y - h, a, 1, shade(roof, 1.32)); R(x, y - h, 1, d, shade(roof, 1.2));
        R(x + a - 1, y - h, 1, d, shade(roof, 0.78)); R(x, y - h + d - 1, a, 1, shade(roof, 0.84));
      },
      tower(cx, cy, r, h, roof, wall) { // round tower
        for (let j = -r; j <= r; j++) { const q = Math.round(Math.sqrt(r * r - j * j)); R(cx + q, cy + j * 0.7 - 2, h * 0.4, 1, 'rgba(20,12,8,.3)'); }
        for (let i = -r - 1; i <= r + 1; i++) { const q = Math.sqrt(Math.max(0, (r + 1) * (r + 1) - i * i)) * 0.7; R(cx + i, cy - h - q - 0.5, 1, h + 2 * q + 1.5, INK); }
        for (let i = -r; i <= r; i++) { const q = Math.sqrt(r * r - i * i) * 0.7; R(cx + i, cy - h, 1, h + q, shade(wall, 1.12 - 0.5 * (i + r) / (2 * r))); }
        for (let j = -Math.round(r * 0.7); j <= r * 0.7; j++) { const q = Math.sqrt(Math.max(0, r * r - (j / 0.7) * (j / 0.7))); R(cx - q, cy - h + j, 2 * q, 1, j < -r * 0.35 ? shade(roof, 1.2) : roof); }
      },
      windows(x, y, n, gap, lit) { for (let i = 0; i < n; i++) { R(x + i * gap, y, 3, 3, INK); R(x + i * gap, y, 3, 2, lit ? '#ffd97a' : '#5f8796'); } },
      crate(x, y, a, col) { R(x - 1, y - 1, a + 2, a + 2, INK); R(x, y, a, a, col); R(x, y, a, 1, shade(col, 1.3)); R(x, y + a / 2, a, 1, shade(col, 0.7)); R(x + a / 2, y, 1, a, shade(col, 0.7)); },
      stripes(x, y, a) { for (let i = 0; i < a; i++) R(x + i, y, 1, 2, (i >> 1) & 1 ? '#e6b93b' : '#2a2522'); }
    };
    return P;
  }

  const WALL = '#b7a488', GREY = '#8b8a86', DARK = '#5a5752';
  const PAINT = {
    hq(P, t) {
      P.slab(0, 0, 64, 48);
      P.box(4, 15, 40, 26, 13, t[1], WALL);
      P.R(8, 6, 32, 16, t[2]); P.R(9, 7, 30, 14, shade(t[1], 1.1)); for (let i = -5; i <= 5; i++) { const q = (5 - Math.abs(i)) * 1.8; P.R(24 - q, 14 + i, q * 2, 1, t[0]); } P.R(21, 13, 6, 2, t[2]); P.R(12, 9, 2, 10, t[0]); P.R(34, 9, 2, 10, t[0]);
      P.windows(8, 32, 3, 6, true); P.windows(30, 32, 2, 6, true);
      P.R(24, 32, 5, 9, INK); P.R(25, 33, 3, 8, '#3d5663');
      P.box(47, 10, 12, 14, 24, GREY, '#9a8a72'); P.windows(49, 5, 2, 6, true); P.windows(49, 11, 2, 6, false);
      P.R(52, -24, 1, 11, INK); P.R(50, -20, 5, 1, INK); P.R(52, -25, 1, 1, '#ff5b3d');
      P.box(48, 33, 11, 9, 7, DARK, '#77716a'); P.R(50, 28, 3, 3, '#2a2826'); P.R(54, 28, 3, 3, '#2a2826');
      P.stripes(4, 44, 40);
    },
    power(P, t) {
      P.slab(0, 0, 32, 32);
      P.box(3, 19, 26, 9, 6, t[1], WALL); P.windows(6, 24, 4, 6, true); P.R(5, 15, 22, 2, t[0]);
      P.tower(9, 12, 6, 15, '#403c39', '#c2b7a6'); P.tower(23, 12, 6, 15, '#403c39', '#c2b7a6');
      P.R(4, 6, 11, 2, t[1]); P.R(18, 6, 11, 2, t[1]);
    },
    supply(P, t) {
      P.slab(0, 0, 48, 48);
      P.box(3, 13, 42, 15, 12, t[1], WALL);
      for (let i = 0; i < 5; i++) { P.R(6 + i * 8, 2, 4, 12, shade(t[1], 0.86)); }
      P.R(3, 7, 42, 2, t[0]);
      P.R(8, 18, 13, 10, INK); P.R(9, 19, 11, 9, '#38332f'); P.R(27, 18, 13, 10, INK); P.R(28, 19, 11, 9, '#38332f');
      for (let i = 0; i < 3; i++) { P.R(9, 19 + i * 2, 11, 1, '#6d665d'); P.R(28, 19 + i * 2, 11, 1, '#6d665d'); }
      P.stripes(8, 29, 13); P.stripes(27, 29, 13);
      P.crate(4, 35, 8, '#b98a4a'); P.crate(14, 37, 7, '#a77a3f'); P.crate(37, 36, 8, '#7f8f58');
      P.R(24, 32, 1, 14, '#e6b93b'); P.R(25, 45, 10, 1, '#e6b93b');
    },
    barracks(P, t) {
      P.slab(0, 0, 48, 32);
      P.box(3, 12, 42, 13, 9, t[2], WALL);
      P.R(3, 3, 42, 5, shade(t[1], 1.05)); P.R(3, 8, 42, 1, t[0]); // pitched roof
      for (let i = 0; i < 7; i++) P.R(6 + i * 6, 3, 1, 12, shade(t[2], 0.8));
      P.windows(7, 18, 2, 6, true); P.windows(33, 18, 2, 6, true);
      P.R(20, 16, 8, 9, INK); P.R(21, 17, 6, 8, '#4a3a2b'); P.R(24, 17, 1, 8, INK);
      for (let i = 0; i < 5; i++) { P.R(2 + i * 4, 27, 4, 3, INK); P.R(2 + i * 4, 27, 3, 2, '#c8b283'); P.R(28 + i * 4, 27, 4, 3, INK); P.R(28 + i * 4, 27, 3, 2, '#c8b283'); }
      P.R(43, -14, 1, 18, INK); P.R(36, -14, 7, 5, t[1]); P.R(36, -14, 7, 1, t[0]);
    },
    factory(P, t) {
      P.slab(0, 0, 64, 48);
      P.box(3, 17, 58, 20, 16, GREY, WALL);
      for (let i = 0; i < 4; i++) { P.R(5 + i * 14, 2, 12, 16, INK); P.R(6 + i * 14, 3, 10, 6, t[1]); P.R(6 + i * 14, 3, 10, 1, t[0]); P.R(6 + i * 14, 9, 10, 8, '#6f97a6'); P.R(6 + i * 14, 9, 10, 2, '#a9cdd6'); P.R(10 + i * 14, 9, 1, 8, '#4a6b78'); }
      P.R(15, 21, 34, 16, INK); P.R(16, 23, 32, 14, '#3b3632');
      for (let i = 0; i < 4; i++) P.R(16, 23 + i * 3, 32, 1, '#6a635a');
      P.stripes(15, 21, 34); P.R(6, 24, 6, 4, t[1]); P.R(52, 24, 6, 4, t[1]);
      P.R(17, 38, 1, 9, '#e6b93b'); P.R(46, 38, 1, 9, '#e6b93b');
      P.tower(55, 7, 3, 16, '#2c2927', '#9a6a52');
    },
    turret(P, t) {
      P.slab(2, 2, 28, 28);
      for (const [x, y] of [[3, 3], [23, 3], [3, 23], [23, 23]]) { P.R(x, y, 6, 6, INK); P.R(x + 1, y + 1, 4, 4, '#c2b7a6'); P.R(x + 1, y + 1, 4, 1, '#ddd3c2'); }
      P.tower(16, 18, 10, 6, t[2], '#9c9184');
    },
    aa(P, t) {
      P.slab(1, 1, 30, 30);
      for (let i = 0; i < 5; i++) { P.R(3 + i * 5, 25, 5, 4, INK); P.R(3 + i * 5, 25, 4, 3, '#c8b283'); P.R(3, 5 + i * 4, 4, 4, INK); P.R(3, 5 + i * 4, 3, 3, '#c8b283'); }
      P.box(9, 11, 16, 14, 6, t[2], '#9c9184'); P.stripes(9, 25, 16);
    },
    airfield(P, t) {
      P.slab(0, 0, 80, 48);
      P.R(1, 17, 78, 30, '#5c5b61'); P.R(1, 17, 78, 1, '#77767c');
      for (let i = 0; i < 90; i++) P.R(2 + IB.hash(i, 3, 74) * 75, 18 + IB.hash(i, 4, 75) * 28, 1, 1, i & 1 ? '#66656b' : '#525157');
      for (let i = 0; i < 3; i++) { const x = 3 + i * 26; for (const [a, b, w, h] of [[0, 20, 5, 1], [0, 20, 1, 5], [17, 20, 5, 1], [21, 20, 1, 5], [0, 45, 5, 1], [0, 41, 1, 5], [17, 45, 5, 1], [21, 41, 1, 5]]) P.R(x + a, b, w, h, '#e6b93b'); P.R(x + 10, 42, 2, 4, '#d9d3c4'); }
      P.box(3, 9, 44, 7, 9, t[1], WALL); // hangar with a rounded roof
      P.R(3, 1, 44, 2, t[0]); P.R(3, 5, 44, 2, t[2]); for (let i = 0; i < 6; i++) P.R(8 + i * 7, 0, 1, 7, shade(t[1], 0.8));
      P.R(9, 9, 32, 7, INK); for (let i = 0; i < 4; i++) P.R(10 + i * 8, 10, 7, 6, i & 1 ? '#6d665d' : '#7a7368');
      P.box(60, 5, 10, 10, 20, t[1], WALL); // control tower
      P.R(58, -20, 14, 7, INK); P.R(59, -19, 12, 5, '#7fb0bf'); P.R(59, -19, 12, 1, '#c9e4ea'); P.R(63, -19, 1, 5, INK); P.R(67, -19, 1, 5, INK); P.R(58, -23, 14, 3, INK); P.R(59, -22, 12, 1, t[0]); P.R(64, -29, 1, 6, INK); P.R(64, -30, 1, 1, '#ff5b3d');
    },
    lab(P, t) {
      P.slab(0, 0, 48, 48);
      P.box(3, 22, 42, 18, 12, GREY, '#d2cabb'); P.R(3, 11, 42, 2, t[0]); P.R(3, 24, 42, 2, t[1]);
      for (let i = 0; i < 5; i++) { P.R(6 + i * 8, 30, 5, 5, INK); P.R(6 + i * 8, 30, 5, 4, i === 2 ? '#38332f' : '#8fd0dd'); }
      P.R(21, 30, 7, 10, INK); P.R(22, 31, 5, 9, '#4c7f8c');
      P.tower(14, 19, 9, 16, '#8fd0dd', '#d2cabb'); // glass dome
      P.R(9, -1, 6, 2, '#e6f7fa'); P.R(8, 1, 3, 2, '#e6f7fa'); P.R(6, 5, 17, 1, '#4c7f8c');
      P.R(34, 0, 3, 12, INK); P.R(35, 1, 1, 11, '#77716a'); // dish
      for (let i = 0; i < 6; i++) { P.R(29 + i, -8 + i, 12 - i, 1, INK); P.R(30 + i, -9 + i, 10 - i, 1, i < 2 ? '#f0ebe0' : '#c9c2b4'); }
      P.R(38, -12, 1, 5, INK); P.R(38, -13, 2, 2, '#ff5b3d');
      P.crate(37, 40, 6, '#7f8f58'); P.stripes(4, 43, 28);
    },
    derrick(P, t) {
      P.slab(0, 0, 32, 32);
      P.R(3, 21, 26, 9, '#3a3430'); P.R(4, 22, 24, 7, '#2a2623'); P.R(6, 23, 8, 2, '#4b433d'); // oil pit
      const L = (x0, y0, x1, y1, col) => { for (let i = 0; i <= 40; i++) P.R(x0 + (x1 - x0) * i / 40, y0 + (y1 - y0) * i / 40, 2, 2, col); };
      P.R(28, 24, 9, 4, 'rgba(20,12,8,.3)');
      for (const [c, o] of [[INK, 1], ['#a9774a', 0]]) { L(5 - o, 24, 13 - o, -20, c); L(26 + o, 24, 18 + o, -20, c); if (!o) { L(7, 14, 23, 4, '#7d5736'); L(24, 14, 9, 4, '#7d5736'); L(9, 2, 20, -8, '#7d5736'); L(22, 2, 11, -8, '#7d5736'); for (const [x, y, w] of [[6, 13, 20], [9, 1, 15], [11, -9, 11]]) P.R(x, y, w, 2, '#c08c5a'); } }
      P.R(10, -24, 13, 5, INK); P.R(11, -23, 11, 3, t[1]); P.R(11, -23, 11, 1, t[0]);
      P.R(15, -18, 2, 40, '#4b433d'); P.R(14, 16, 4, 6, INK); P.R(15, 17, 2, 4, t[0]);
      P.tower(26, 24, 4, 7, t[1], '#8b8a86');
    },
    silo(P, t) {
      P.slab(0, 0, 48, 48);
      P.R(5, 11, 38, 34, '#6d665d'); P.R(6, 12, 36, 32, '#8b8a86'); P.stripes(6, 12, 36); P.stripes(6, 42, 36);
      for (let j = -11; j <= 11; j++) { const q = Math.round(Math.sqrt(144 - j * j)); P.R(24 - q, 28 + j * 0.8, q * 2, 1, INK); const p = Math.round(Math.sqrt(Math.max(0, 100 - j * j))); P.R(24 - p, 28 + j * 0.8, p * 2, 1, '#2f2b29'); }
      P.R(21, 6, 6, 24, INK); P.R(22, 8, 4, 21, '#e4ddce'); P.R(22, 8, 1, 21, '#fbf6ea'); P.R(23, 4, 2, 4, INK); P.R(22, 6, 4, 4, '#d8432f'); P.R(22, 17, 4, 2, t[1]); P.R(19, 25, 3, 5, INK); P.R(26, 25, 3, 5, INK);
      P.box(4, 6, 12, 9, 10, t[1], WALL); P.windows(6, 9, 2, 5, true); P.R(36, -4, 2, 16, INK); P.R(37, -3, 1, 14, '#c0b6a6'); P.R(33, -4, 8, 2, INK); P.R(36, -7, 2, 2, '#ff5b3d');
      P.box(34, 32, 9, 9, 6, t[2], '#77716a');
    },
    dome(P, t) {
      P.slab(0, 0, 32, 32);
      for (const [x, y] of [[4, 5], [22, 5], [4, 22], [22, 22]]) { P.box(x, y + 3, 6, 4, 5, '#8fd0dd', '#5a5752'); }
      P.tower(16, 19, 8, 8, t[1], '#8b8a86'); P.tower(16, 11, 5, 5, '#c9f3ff', '#4c7f8c'); P.R(13, 3, 3, 2, '#ffffff');
      P.R(11, 16, 11, 1, t[0]);
    },
    wall(P, t, m) { // m says on which sides the wall goes on: 1 up, 2 right, 4 down, 8 left
      const top = '#aba397', face = '#7b7469', H = 7;
      const part = (x, y, w, h) => { P.R(x, y + h - H, w, H, face); P.R(x, y + h - 1, w, 1, '#4d4841'); P.R(x, y - H, w, h, top); P.R(x, y - H, w, 1, '#c9c1b3'); };
      P.R(3, 8, 13, 7, 'rgba(20,12,8,.28)');
      if (m & 1) part(5, 0, 6, 6);
      if (m & 8) part(0, 5, 5, 6);
      if (m & 2) part(11, 5, 5, 6);
      P.R(3, -5, 10, 18, INK); part(4, 3, 8, 9); P.R(6, -2, 4, 4, t[1]); P.R(6, -2, 4, 1, t[0]);
      if (m & 4) { P.R(5, 5, 6, 11 - H + 6, top); P.R(5, 5, 1, 10, '#c9c1b3'); }
    }
  };

  const cache = {};
  IB.OFF = { x: SIDE, y: TOP };
  IB.house = function (type, nation, sides) {
    const k = type + '/' + nation + (sides ? '/' + sides : '');
    if (!cache[k]) { const d = IB.BUILDINGS[type], P = painter(d.w, d.h); PAINT[d.key](P, IB.NATIONS[nation].c, sides || 0); cache[k] = P.c; }
    return cache[k];
  };
  IB.pile = function (level) { // supply depot, level 0 to 4
    const k = 'pile' + level;
    if (!cache[k]) {
      const P = painter(3, 2); P.slab(0, 0, 48, 32);
      const spots = [[3, 17, 9, '#b98a4a'], [14, 19, 8, '#a77a3f'], [25, 17, 9, '#7f8f58'], [36, 19, 9, '#b98a4a'], [5, 5, 9, '#7f8f58'], [17, 6, 9, '#b98a4a'], [28, 4, 9, '#a77a3f'], [38, 6, 8, '#7f8f58'],
        [9, 10, 9, '#c79a58'], [21, 11, 9, '#b98a4a'], [32, 10, 9, '#8f9f66'], [15, 2, 9, '#a77a3f'], [27, -3, 9, '#c79a58']];
      spots.slice(0, [2, 5, 8, 11, 13][level]).forEach(s => P.crate(...s));
      cache[k] = P.c;
    }
    return cache[k];
  };
  IB.houseIcon = function (type, nation) {
    const s = IB.house(type, nation, IB.BUILDINGS[type].wall ? 10 : 0), c = IB.canvas(56, 44), g = c.getContext('2d'), z = Math.min(1, 54 / s.width, 44 / s.height);
    g.imageSmoothingEnabled = z < 1;
    g.drawImage(s, Math.round(28 - s.width * z / 2), Math.round(22 - s.height * z / 2), s.width * z, s.height * z);
    if (IB.BUILDINGS[type].weapon) g.drawImage(IB.gun(nation, IB.BUILDINGS[type].key), 30 * IB.SPRITE, 0, IB.SPRITE, IB.SPRITE, 6, -4, IB.SPRITE, IB.SPRITE);
    return c;
  };
})();
