// Iron Borders - all pixel art is painted by code: terrain, vehicles and soldiers.
(function () {
  'use strict';
  const IB = window.IB, T = IB.T, TS = IB.TILE;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  IB.canvas = canvas;

  // ---- vehicles: boxes with a height, turned to 32 directions and then lit from the top left ----
  const SIZE = 44, SS = 4, DIRS = 32;
  IB.SPRITE = SIZE;
  const treads = (b, x, y, w, h) => {
    b.push([x, y, w, h, '#2b2a2c', 1.5]);
    for (let i = 0; i < w; i += 3) b.push([x + i, y, 1.4, h, '#4b494a', 1.5]);
  };
  const wheel = (b, x, y) => { b.push([x, y, 5, 3, '#232225', 1.5]); b.push([x + 1.5, y, 2, 3, '#4a484b', 1.5]); };
  const MODELS = {
    scout: {
      body: b => {
        wheel(b, -8, -6.5); wheel(b, 4, -6.5); wheel(b, -8, 3.5); wheel(b, 4, 3.5);
        b.push([-9, -4.5, 19, 9, 'T2', 2.5], [7, -3.5, 4, 7, 'T1', 2], [2, -3.5, 3, 7, '#27414f', 3], [-9, -4.5, 3, 9, 'T3', 2.5],
          [-5, -3.5, 6, 7, 'T1', 3.2], [10, -4, 1, 2, '#fff2b0', 2], [10, 2, 1, 2, '#fff2b0', 2]);
      },
      turret: b => b.push([-3, -2.5, 5, 5, 'T3', 5], [1, -1, 8, 2, '#3b3a3d', 4.8], [-2, -1, 2, 2, '#1f1e20', 5.6])
    },
    light: {
      body: b => {
        treads(b, -11, -8.5, 22, 4.5); treads(b, -11, 4, 22, 4.5);
        b.push([-10, -5, 20, 10, 'T2', 2.6], [7, -5, 4, 10, 'T1', 2], [-10, -4, 5, 8, 'T3', 3], [-9, -3, 1, 6, '#26251f', 3], [-7, -3, 1, 6, '#26251f', 3]);
      },
      turret: b => b.push([-5, -4.5, 10, 9, 'T2', 5], [-4, -3.5, 7, 7, 'T1', 5.5], [-3, -2, 3.5, 3.5, 'T3', 6.4], [5, -1.1, 10, 2.2, '#6a6a66', 4.6], [13.5, -1.6, 2, 3.2, '#3c3c3a', 4.8])
    },
    main: {
      body: b => {
        treads(b, -14, -10.5, 28, 5.5); treads(b, -14, 5, 28, 5.5);
        b.push([-13, -10.5, 9, 3, 'T3', 2.4], [-3, -10.5, 8, 3, 'T3', 2.4], [-13, 7.5, 9, 3, 'T3', 2.4], [-3, 7.5, 8, 3, 'T3', 2.4],
          [-13, -6, 26, 12, 'T2', 3], [9, -6, 5, 12, 'T1', 2.3], [-13, -5, 7, 10, 'T3', 3.5], [-12, -4, 1, 8, '#26251f', 3.5], [-10, -4, 1, 8, '#26251f', 3.5], [-8, -4, 1, 8, '#26251f', 3.5]);
      },
      turret: b => b.push([-8, -5.5, 15, 11, 'T2', 5.5], [-10, -4, 3, 8, '#514d44', 5], [-5, -4.5, 9, 9, 'T1', 6], [-4, 0, 4, 4, 'T3', 7], [1, -4, 2, 2, '#27414f', 6.6],
        [7, -2, 3, 4, 'T3', 5.4], [9, -1.4, 9, 2.8, '#6a6a66', 5.2], [17, -2, 3, 4, '#3c3c3a', 5.4])
    },
    arty: {
      body: b => {
        treads(b, -13, -9, 24, 4.5); treads(b, -13, 4.5, 24, 4.5);
        b.push([-13, -5.5, 24, 11, 'T2', 2.6], [6, -5.5, 5, 11, 'T3', 3], [7, -4, 2, 3, '#27414f', 3.2], [-15, -7, 3, 14, '#4b4840', 2], [-11, -4, 7, 8, '#4b4840', 2.8]);
      },
      turret: b => b.push([-9, -5, 9, 10, 'T2', 5], [-8, -4, 5, 8, 'T1', 5.6], [-11, -2, 4, 4, '#4b4840', 5], [0, -2.5, 5, 5, 'T3', 5.4], [4, -1.4, 14, 2.8, '#74746e', 6], [17, -2.2, 3, 4.4, '#3c3c3a', 6.2])
    }
  };

  MODELS.truck = {
    body: b => {
      wheel(b, -12, -7.5); wheel(b, -6, -7.5); wheel(b, 6, -7.5); wheel(b, -12, 4.5); wheel(b, -6, 4.5); wheel(b, 6, 4.5);
      b.push([-14, -6, 18, 12, '#4b4840', 2.5], [-14, -6, 18, 1.5, 'T3', 3.4], [-14, 4.5, 18, 1.5, 'T3', 3.4], [-14, -6, 1.5, 12, 'T3', 3.4],
        [4, -5.5, 8, 11, 'T2', 4], [5, -4.5, 3, 9, 'T1', 4.5], [9, -4.5, 2, 9, '#27414f', 4.2], [12, -5, 1, 2, '#fff2b0', 2.5], [12, 3, 1, 2, '#fff2b0', 2.5]);
    },
    turret: b => b.push([-12, -4, 7, 8, '#b98a4a', 5], [-9, -4, 1, 8, '#7f5c2c', 5], [-4.5, -4, 7, 8, '#a77a3f', 4.6], [-1.5, -4, 1, 8, '#7f5c2c', 4.6]) // the cargo
  };
  MODELS.flak = {
    body: b => {
      wheel(b, -11, -7.5); wheel(b, -4, -7.5); wheel(b, 6, -7.5); wheel(b, -11, 4.5); wheel(b, -4, 4.5); wheel(b, 6, 4.5);
      b.push([-13, -5.5, 24, 11, 'T2', 2.6], [6, -5, 6, 10, 'T1', 3.6], [8, -4, 2, 8, '#27414f', 3.8], [-13, -5.5, 2, 11, 'T3', 3], [12, -4.5, 1, 2, '#fff2b0', 2.4], [12, 2.5, 1, 2, '#fff2b0', 2.4]);
    },
    turret: b => b.push([-9, -4.5, 9, 9, 'T2', 5.2], [-7, -3, 4, 6, 'T1', 6], [-1, -4.6, 11, 1.4, '#74746e', 5.6], [-1, -2.2, 11, 1.4, '#5c5c58', 5.8], [-1, 0.8, 11, 1.4, '#5c5c58', 5.8], [-1, 3.2, 11, 1.4, '#74746e', 5.6], [9, -5, 2, 10, '#2f2f2e', 5.4], [-11, -2, 2, 4, '#8fa3ab', 6.6])
  };
  MODELS.heli = {
    body: b => b.push([-7, -4, 14, 8, 'T2', 4], [5, -3, 5, 6, 'T1', 3.6], [5, -2, 4, 4, '#7fb0bf', 4.6], [-19, -1.2, 13, 2.4, 'T3', 3.8], [-20, -3.5, 3, 7, 'T1', 4.2], [-2, -9, 3, 18, 'T3', 3.4],
      [-4, -9.5, 8, 2.6, '#4b4840', 3.8], [-4, 6.9, 8, 2.6, '#4b4840', 3.8], [4, -9, 1, 1.6, '#e8d9b0', 4], [4, 7.4, 1, 1.6, '#e8d9b0', 4], [-5, -2, 7, 4, 'T1', 4.6], [-1.5, -1.5, 3, 3, '#2f2f2e', 5.6], [10, -0.8, 2, 1.6, '#3c3c3a', 3]),
    turret: () => {}
  };
  MODELS.jet = {
    body: b => {
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.push([-9 + i * 0.4, s > 0 ? 1.5 + i * 1.6 : -3.1 - i * 1.6, 13 - i * 2, 1.7, i > 4 ? 'T1' : 'T2', 3.4]);
      b.push([-14, -2.2, 24, 4.4, 'T2', 4], [10, -1.6, 4, 3.2, 'T1', 3.8], [14, -0.7, 2, 1.4, '#e8e2d2', 3.6], [4, -1.4, 5, 2.8, '#27414f', 4.8], [-14, -6, 4, 3.6, 'T3', 3.6], [-14, 2.4, 4, 3.6, 'T3', 3.6],
        [-13, -0.6, 7, 1.2, 'T3', 5.2], [-15, -1.6, 1.5, 3.2, '#ff9a2e', 3.8], [-3, -7, 6, 1.4, '#e8e2d2', 3.8], [-3, 5.6, 6, 1.4, '#e8e2d2', 3.8]);
    },
    turret: () => {}
  };
  MODELS.bomber = { // flying wing
    body: b => {
      for (let i = 0; i < 11; i++) for (const s of [-1, 1]) { const x1 = 11 - i * 1.75, ch = 13 - i * 0.75, y = s > 0 ? i * 1.75 : -(i + 1) * 1.75; b.push([x1 - ch, y, ch, 1.9, i % 4 === 3 ? 'T3' : '#454852', 3.4], [x1 - 1.6, y, 1.6, 1.9, i > 8 ? 'T1' : 'T2', 3.5]); }
      b.push([-4, -3, 12, 6, '#545862', 4.4], [4, -1.6, 4, 3.2, '#8fc3cf', 5.2], [-6, -4.6, 5, 2.6, '#2b2d33', 4.6], [-6, 2, 5, 2.6, '#2b2d33', 4.6], [-2, -1, 4, 2, 'T1', 5]);
    }, turret: () => {}
  };
  MODELS.twin = {
    body: b => {
      treads(b, -16, -12, 32, 6.5); treads(b, -16, 5.5, 32, 6.5);
      b.push([-15, -12, 9, 3, 'T3', 2.6], [-5, -12, 9, 3, 'T3', 2.6], [5, -12, 8, 3, 'T2', 2.6], [-15, 9, 9, 3, 'T3', 2.6], [-5, 9, 9, 3, 'T3', 2.6], [5, 9, 8, 3, 'T2', 2.6],
        [-15, -7, 30, 14, 'T2', 3.2], [11, -7, 5, 14, 'T1', 2.5], [-15, -6, 8, 12, 'T3', 3.7], [-14, -5, 1, 10, '#26251f', 3.8], [-12, -5, 1, 10, '#26251f', 3.8], [-10, -5, 1, 10, '#26251f', 3.8]);
    },
    turret: b => b.push([-10, -7.5, 18, 15, 'T2', 5.8], [-13, -5, 4, 10, '#514d44', 5.2], [-7, -6, 11, 12, 'T1', 6.4], [-5, 1.5, 4, 4, 'T3', 7.4], [2, -5.5, 2, 2, '#27414f', 7], [7, -6, 3, 4.5, 'T3', 5.8], [7, 1.5, 3, 4.5, 'T3', 5.8],
      [9, -5, 10, 2.6, '#6a6a66', 5.6], [9, 2.4, 10, 2.6, '#6a6a66', 5.6], [18, -5.6, 3, 3.8, '#3c3c3a', 5.8], [18, 1.8, 3, 3.8, '#3c3c3a', 5.8])
  };
  MODELS.destroyer = {
    body: b => {
      treads(b, -14, -9.5, 28, 5); treads(b, -14, 4.5, 28, 5);
      b.push([-13, -9.5, 26, 2, 'T3', 2.6], [-13, 7.5, 26, 2, 'T3', 2.6], [-14, -6, 28, 12, 'T2', 3], [9, -5, 5, 10, 'T1', 2.6], [-11, -5, 14, 10, 'T1', 4.6], [-10, -4, 8, 8, 'T2', 5.2], [-13, -4, 3, 8, '#514d44', 3.6],
        [-8, 0.5, 3, 3, 'T3', 6], [1, -2.5, 5, 5, 'T3', 4.8], [5, -1.3, 14, 2.6, '#74746e', 5], [18, -2.2, 3.4, 4.4, '#3c3c3a', 5.2], [-2, -4.5, 2, 1.5, '#27414f', 5.4]);
    }, turret: () => {}
  };
  MODELS.mech = {
    body: b => b.push([-7, -11, 14, 6, '#3a3a3d', 1.6], [-7, 5, 14, 6, '#3a3a3d', 1.6], [3, -10.5, 5, 5, 'T3', 2.2], [3, 5.5, 5, 5, 'T3', 2.2], [-4, -9.5, 6, 4, 'T2', 3], [-4, 5.5, 6, 4, 'T2', 3], [-4, -6, 6, 12, '#4b4840', 3.2]),
    turret: b => b.push([-7, -7, 11, 14, 'T2', 6], [-5, -4, 8, 8, 'T1', 7], [2, -2, 3, 4, '#8fd0dd', 7.6], [-9, -5, 3, 10, '#4b4840', 5.6], [-10, -3.5, 2, 2, '#ff9a2e', 5.2], [-10, 1.5, 2, 2, '#ff9a2e', 5.2],
      [-5, -12, 8, 5, 'T3', 5.8], [-5, 7, 8, 5, 'T3', 5.8], [3, -11, 11, 3, '#6a6a66', 5.6], [3, 8, 11, 3, '#6a6a66', 5.6], [13, -11.4, 2, 3.8, '#2f2f2e', 5.8], [13, 7.6, 2, 3.8, '#2f2f2e', 5.8])
  };
  MODELS.mechair = {
    body: b => {
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.push([-5 - i * 0.8, s > 0 ? 6 + i * 1.7 : -7.7 - i * 1.7, 10 - i * 1.1, 1.8, i > 4 ? 'T1' : 'T3', 3.6]);
      b.push([-8, -6, 14, 12, 'T2', 4.4], [-5, -4, 9, 8, 'T1', 5.4], [3, -2, 4, 4, '#8fd0dd', 6], [6, -5.5, 8, 2.4, '#6a6a66', 4.4], [6, 3.1, 8, 2.4, '#6a6a66', 4.4], [-12, -5, 5, 4, '#4b4840', 4], [-12, 1, 5, 4, '#4b4840', 4], [-14, -4.4, 2, 2.8, '#ffb35c', 4], [-14, 1.6, 2, 2.8, '#ffb35c', 4]);
    }, turret: () => {}
  };
  // anti-air site: four launch tubes and a small radar
  const TUBES = [[-7, -7, 11, 14, 'T2', 6], [-9, -2.5, 3, 5, '#8fa3ab', 7.6], [-4, -6.5, 14, 2.4, '#74746e', 7], [-4, -3, 14, 2.4, '#5c5c58', 7.2], [-4, 0.6, 14, 2.4, '#5c5c58', 7.2], [-4, 4.1, 14, 2.4, '#74746e', 7],
    [9, -6.5, 2, 2.4, '#2f2f2e', 7.1], [9, -3, 2, 2.4, '#2f2f2e', 7.3], [9, 0.6, 2, 2.4, '#2f2f2e', 7.3], [9, 4.1, 2, 2.4, '#2f2f2e', 7.1]];
  const GUN = [[-7, -6, 13, 12, 'T2', 6], [-5, -5, 9, 10, 'T1', 6.6], [-9, -4, 3, 8, '#514d44', 5.6], [5, -3.6, 13, 2.4, '#6a6a66', 5.6], [5, 1.2, 13, 2.4, '#6a6a66', 5.6], [16, -4, 3, 3.2, '#3c3c3a', 5.8], [16, 0.8, 3, 3.2, '#3c3c3a', 5.8], [-3, -2, 4, 4, 'T3', 7.4]];

  function vehicleSheet(boxes, colors, shadow) {
    const big = SIZE * SS, col = new Int16Array(big * big).fill(-1), hgt = new Float32Array(big * big), pal = [];
    boxes.forEach(([x, y, w, h, c, z]) => {
      const key = c[0] === 'T' ? colors[+c[1] - 1] : c;
      let ci = pal.findIndex(p => p.key === key);
      if (ci < 0) { ci = pal.length; pal.push({ key, v: rgb(key) }); }
      for (let j = Math.round((y + SIZE / 2) * SS); j < Math.round((y + h + SIZE / 2) * SS); j++)
        for (let i = Math.round((x + SIZE / 2) * SS); i < Math.round((x + w + SIZE / 2) * SS); i++) {
          const k = j * big + i;
          if (z >= hgt[k]) { hgt[k] = z; col[k] = ci; }
        }
    });
    const c = canvas(SIZE * DIRS, SIZE), g = c.getContext('2d'), img = g.createImageData(c.width, SIZE), px = img.data;
    const pc = new Int16Array(SIZE * SIZE), pz = new Float32Array(SIZE * SIZE);
    for (let d = 0; d < DIRS; d++) {
      const a = d / DIRS * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      pc.fill(-1); pz.fill(0);
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) for (let s = 0; s < 4; s++) {
        const X = x - SIZE / 2 + (s & 1 ? 0.75 : 0.25), Y = y - SIZE / 2 + (s & 2 ? 0.75 : 0.25);
        const u = Math.floor((X * ca + Y * sa + SIZE / 2) * SS), v = Math.floor((Y * ca - X * sa + SIZE / 2) * SS);
        if (u < 0 || v < 0 || u >= big || v >= big) continue;
        const k = v * big + u, o = y * SIZE + x;
        if (col[k] >= 0 && hgt[k] > pz[o]) { pz[o] = hgt[k]; pc[o] = col[k]; }
      }
      const at = (x, y) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? 0 : pz[y * SIZE + x]);
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        const o = y * SIZE + x, q = (y * c.width + d * SIZE + x) * 4;
        if (pc[o] >= 0) {
          let m = 1;
          if (at(x, y - 1) < pz[o] - 0.3 || at(x - 1, y) < pz[o] - 0.3) m = 1.22;
          else if (at(x, y + 1) < pz[o] - 0.3 || at(x + 1, y) < pz[o] - 0.3) m = 0.74;
          else if (at(x - 1, y - 1) > pz[o] + 1.4) m = 0.7;
          const v = pal[pc[o]].v;
          for (let i = 0; i < 3; i++) px[q + i] = Math.min(255, v[i] * m);
          px[q + 3] = 255;
        } else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) {
          px[q] = 22; px[q + 1] = 18; px[q + 2] = 20; px[q + 3] = 255;
        } else if (shadow && (at(x - 2, y - 2) || at(x - 3, y - 3))) px[q + 3] = 85;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // ---- soldiers: 8 directions x 3 frames, 16 x 16 pixels ----
  function soldierSheet(kind, colors) {
    const rocket = kind === 'rocket', sniper = kind === 'sniper', engineer = kind === 'engineer', hacker = kind === 'hacker';
    const S = 16, c = canvas(S * 24, S), g = c.getContext('2d');
    for (let d = 0; d < 8; d++) for (let f = 0; f < 3; f++) {
      const t = canvas(S, S), p = t.getContext('2d'), a = d / 8 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const r = (x, y, w, h, col) => { p.fillStyle = col; p.fillRect(x, y, w, h); };
      const gun = () => {
        if (engineer) { r(ca < -0.3 ? 3 : 11, 10, 4, 3, '#8a5a2c'); r(ca < -0.3 ? 3 : 11, 10, 4, 1, '#d9b04a'); return; } // toolbox
        if (hacker) { const o = ca < -0.3 ? 2 : 9; r(o, 8, 5, 3, '#26292b'); r(o + 1, 8, 3, 2, '#7dff9a'); return; } // laptop
        const n = rocket ? 7 : sniper ? 8 : 6;
        for (let i = rocket ? -3 : 0; i < n; i++) {
          const x = Math.round(7.5 + ca * i), y = Math.round((rocket ? 6 : 8) + sa * i * 0.75);
          r(x, y, rocket ? 2 : 1, rocket ? 2 : 1, i > n - 2 ? '#1c1b1d' : rocket ? '#5d6650' : '#3a383a');
        }
      };
      if (sa < -0.3) gun();
      const l = f === 1 ? 1 : 0, m = f === 2 ? 1 : 0;
      r(6, 11, 2, 3 - l, '#4a4234'); r(9, 11, 2, 3 - m, '#4a4234');
      r(6, 7, 5, 4, colors[1]); r(6, 7, 5, 1, colors[0]); r(10, 8, 1, 3, colors[2]); r(6, 10, 5, 1, '#5b4f38');
      r(7, 4, 3, 3, '#d9a77c');
      if (engineer) { r(6, 3, 5, 2, '#e0a526'); r(7, 2, 3, 1, '#ffd35c'); r(6, 7, 1, 3, '#e8d9b0'); r(10, 7, 1, 3, '#e8d9b0'); }
      else if (hacker) { r(6, 2, 5, 3, '#33363c'); r(6, 5, 1, 2, '#33363c'); r(10, 5, 1, 2, '#24262b'); r(7, 5, 3, 1, '#7dff9a'); r(6, 7, 5, 3, '#4a4e57'); r(6, 7, 5, 1, colors[1]); }
      else if (sniper) { r(6, 2, 5, 3, '#5d6650'); r(6, 5, 1, 3, '#5d6650'); r(10, 5, 1, 3, '#4a5240'); }
      else { r(6, 3, 5, 2, colors[2]); r(7, 2, 3, 1, colors[1]); }
      if (sa >= -0.3) gun();
      const im = p.getImageData(0, 0, S, S), o = p.createImageData(S, S);
      const on = (x, y) => x >= 0 && y >= 0 && x < S && y < S && im.data[(y * S + x) * 4 + 3] > 0;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const k = (y * S + x) * 4;
        if (on(x, y)) for (let i = 0; i < 4; i++) o.data[k + i] = im.data[k + i];
        else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) { o.data[k] = 22; o.data[k + 1] = 18; o.data[k + 2] = 20; o.data[k + 3] = 255; }
        else if (y >= 12 && y <= 14 && x > 3 && x < 14) o.data[k + 3] = 70;
      }
      g.putImageData(o, (d * 3 + f) * S, 0);
    }
    return c;
  }

  const sheets = {};
  IB.sheet = function (type, nation) {
    const k = type + '/' + nation;
    if (sheets[k]) return sheets[k];
    const key = IB.UNITS[type].key, col = IB.NATIONS[nation].c, m = MODELS[key];
    if (!m) return (sheets[k] = { man: soldierSheet(key, col) });
    const b = [], t = [];
    m.body(b); m.turret(t);
    const air = IB.UNITS[type].air, s = (sheets[k] = { body: vehicleSheet(b, col, !air), turret: t.length ? vehicleSheet(t, col, false) : null });
    if (air) { // a dark copy to draw as the shadow on the ground
      s.shade = canvas(s.body.width, s.body.height); const g = s.shade.getContext('2d');
      g.drawImage(s.body, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(20,12,8,.38)'; g.fillRect(0, 0, s.body.width, s.body.height);
    }
    return s;
  };

  IB.gun = (nation, key) => sheets[key + '-gun/' + nation] || (sheets[key + '-gun/' + nation] = vehicleSheet(key === 'aa' ? TUBES : GUN, IB.NATIONS[nation].c, false));

  // Small picture of a unit for the interface
  IB.icon = function (type, nation) {
    const c = canvas(44, 32), g = c.getContext('2d'), s = IB.sheet(type, nation);
    g.imageSmoothingEnabled = false;
    if (s.man) g.drawImage(s.man, 3 * 16, 0, 16, 16, 6, 0, 32, 32);
    else for (const l of [s.body, s.turret]) if (l) g.drawImage(l, 30 * SIZE, 0, SIZE, SIZE, 0, -6, SIZE, SIZE);
    return c;
  };

  // ---- terrain, painted once per match ----
  IB.paintMap = function (map) {
    const { W, H, t, pw, ph } = map, N = IB.noise, hash = IB.hash;
    const c = canvas(pw, ph), g = c.getContext('2d'), img = g.createImageData(pw, ph), d = img.data;
    const kind = new Uint8Array(pw * ph), snow = map.theme === 'snow', city = map.theme === 'city', wob = city ? 5 : 17, tall = city ? 12 : 7;
    const tile = (x, y) => t[Math.max(0, Math.min(H - 1, Math.floor(y / TS))) * W + Math.max(0, Math.min(W - 1, Math.floor(x / TS)))];
    // Wobble the borders between tiles so the ground does not look like squares
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const real = tile(x, y);
      if (real === T.BRIDGE) { kind[y * pw + x] = real; continue; }
      const jx = (N(x / 7, y / 7, 21) - 0.5) * wob, jy = (N(x / 7, y / 7, 22) - 0.5) * wob;
      const k = tile(x + jx, y + jy);
      kind[y * pw + x] = k === T.BRIDGE ? (real === T.WATER ? T.WATER : T.SAND) : k;
    }
    const K = (x, y) => kind[Math.max(0, Math.min(ph - 1, y)) * pw + Math.max(0, Math.min(pw - 1, x))];
    const wet = k => k === T.WATER || k === T.FORD || k === T.BRIDGE;
    const pick = (list, v) => list[Math.max(0, Math.min(list.length - 1, Math.floor(v * list.length)))];
    const C = snow ? { sand: ['#c6d3de', '#d0dce5', '#dae5ec', '#e4ecf2', '#edf3f7'], road: ['#97999d', '#a3a4a6', '#afafaf'], top: ['#8b95a1', '#a9b4bf', '#d5dfe7', '#e9f0f4'], face: ['#3e444e', '#4b525d', '#59616c'],
      deep: ['#1f4a66', '#25536f', '#2b5c79'], shallow: ['#8fb9cc', '#a3c8d8', '#b6d5e2'], ford: ['#b3cfdb', '#c1dae4', '#cfe3eb'], foam: '#f7fbfd', wet: '#afc1ce', edge: '#ffffff' }
      : city ? { sand: ['#8a8375', '#938c7d', '#9b9484', '#a39c8b', '#aba493'], road: ['#55545a', '#5c5b61', '#636268'], top: ['#5d554d', '#6b6259', '#776d62', '#82776b'], face: ['#4a433c', '#575047', '#645c51'],
        deep: ['#23566b', '#286077', '#2d6a82'], shallow: ['#3d8794', '#4793a0', '#529fa9'], ford: ['#7f9c8a', '#8aa793', '#97b19b'], foam: '#cfe6dc', wet: '#77705f', edge: '#b3a797' }
        : { sand: ['#b98d58', '#c39762', '#cba06a', '#d1a871', '#d8b07b'], road: ['#96734c', '#a07c53', '#aa865c'], top: ['#7f6350', '#8b6d57', '#977862', '#a3836b'], face: ['#4d3a33', '#5a443a', '#664e42'],
          deep: ['#23566b', '#286077', '#2d6a82'], shallow: ['#3d8794', '#4793a0', '#529fa9'], ford: ['#7f9c8a', '#8aa793', '#97b19b'], foam: '#cfe6dc', wet: '#a37f55', edge: '#c4a283' };
    const sand = C.sand.map(rgb), road = C.road.map(rgb), top = C.top.map(rgb), face = C.face.map(rgb), deep = C.deep.map(rgb), shallow = C.shallow.map(rgb), ford = C.ford.map(rgb);
    const foam = rgb(C.foam), wetSand = rgb(C.wet), edge = rgb(C.edge), wallTop = rgb('#a0958a'), lane = rgb('#b9b4a4'), glass = rgb('#22201f');
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const k = kind[y * pw + x], dith = ((x + y) & 1) * 0.08 + hash(x, y, 5) * 0.06;
      const big = N(x / 46, y / 34, 11) * 0.62 + N(x / 13, y / 8, 12) * 0.3;
      let v, m = 1;
      if (k === T.ROCK) {
        if (!(K(x, y + tall) === T.ROCK)) {
          v = pick(face, N(x / 2.2, y / 9, 31) * 0.9 + dith);
          if (city && x % 9 > 2 && x % 9 < 7 && K(x, y + 4) === T.ROCK && K(x, y + 9) !== T.ROCK) v = glass; // broken windows
        }
        else {
          v = pick(top, N(x / 10, y / 8, 32) * 0.8 + dith);
          if (K(x, y - 1) !== T.ROCK || K(x - 1, y) !== T.ROCK) v = edge;
          else if (K(x, y + tall + 1) !== T.ROCK) v = edge;
          else if (city && N(x / 9, y / 9, 34) < 0.62 && (x % 28 < 2 || y % 24 < 2)) v = wallTop; // what is left of the inner walls
          else if (N(x / 5, y / 5, 33) > 0.8) m = 0.82;
        }
      } else if (k === T.WATER || k === T.FORD) {
        const near = r => !wet(K(x - r, y)) || !wet(K(x + r, y)) || !wet(K(x, y - r)) || !wet(K(x, y + r));
        if (near(1)) v = foam;
        else if (k === T.FORD) v = pick(ford, N(x / 9, y / 4, 41) * 0.9 + dith);
        else if (near(6) || K(x, y - 7) === T.FORD || K(x, y + 7) === T.FORD) v = pick(shallow, N(x / 9, y / 4, 41) * 0.9 + dith);
        else if (snow && N(x / 17, y / 9, 43) > 0.6) v = N(x / 17, y / 9, 43) > 0.63 ? pick(sand, 0.5 + dith * 3) : shallow[0]; // ice
        else v = pick(deep, N(x / 12, y / 5, 42) * 0.9 + dith);
        if (map.bridgeV ? K(x - 6, y) === T.BRIDGE : K(x, y - 6) === T.BRIDGE || K(x, y - 12) === T.BRIDGE) m = 0.68;
      } else if (k === T.BRIDGE) {
        const V = map.bridgeV, B = o => (V ? K(x + o, y) : K(x, y + o)), along = V ? y : x, first = B(-3) !== T.BRIDGE, last = B(3) !== T.BRIDGE;
        v = first || last ? rgb('#6d6a66') : rgb((along >> 2) & 1 ? '#8d8a84' : '#969389');
        if (along % 24 < 1) m = 0.7;
        if (B(-1) !== T.BRIDGE || B(-4) !== T.BRIDGE && !first) m = 1.25;
        if (!first && !last && hash(x >> 1, y >> 1, 8) > 0.95) m = 0.86;
      } else {
        v = k === T.ROAD ? pick(road, big * 0.7 + 0.1 + dith) : pick(sand, big + dith);
        if (city && k === T.ROAD) { // lane marks in the middle of the streets
          const a = (x + 96) % 192, b = (y + 96) % 192;
          if (((a === 39 || a === 40) && b > 84 && y % 26 < 13) || ((b === 39 || b === 40) && a > 84 && x % 26 < 13)) if (N(x / 11, y / 11, 35) > 0.3) v = lane;
        }
        if (!city && k === T.SAND && Math.abs((y + N(x / 20, y / 20, 13) * 40) % 23) < 1 && N(x / 18, y / 9, 14) > 0.6) m = 0.93; // wind ripples
        if (wet(K(x - 4, y)) || wet(K(x + 4, y)) || wet(K(x, y - 4)) || wet(K(x, y + 4))) if (K(x + 4, y) !== T.BRIDGE && K(x - 4, y) !== T.BRIDGE && K(x, y - 4) !== T.BRIDGE && K(x, y + 4) !== T.BRIDGE) v = wetSand;
        if (K(x - 2, y - 3) === T.ROCK || K(x - 4, y - 5) === T.ROCK) m *= 0.72; // cliff shadow
      }
      const q = (y * pw + x) * 4;
      d[q] = Math.min(255, v[0] * m); d[q + 1] = Math.min(255, v[1] * m); d[q + 2] = Math.min(255, v[2] * m); d[q + 3] = 255;
    }
    g.putImageData(img, 0, 0);

    // scattered details
    const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    for (let i = 0; i < W * H / 12; i++) {
      const x = Math.floor(hash(i, 1, 61) * (pw - 20)) + 10, y = Math.floor(hash(i, 2, 62) * (ph - 20)) + 10, z = hash(i, 3, 63);
      let open = true;
      for (const [a, b] of [[-8, -8], [8, -8], [-8, 8], [8, 8], [0, 0]]) if (K(x + a, y + b) !== T.SAND) open = false;
      if (!open) continue;
      if (snow) {
        if (z < 0.4) { // pine tree
          r(x - 3, y + 11, 13, 2, 'rgba(30,45,65,.28)'); r(x + 2, y + 9, 2, 3, '#4a3527');
          [[0, 7, 6], [1, 4, 4], [2, 1, 2]].forEach(([a, b, w]) => { r(x + a - 1, y + b, w + 2, 3, '#24443c'); r(x + a, y + b, w, 2, '#356053'); r(x + a - 1, y + b, w / 2 + 1, 1, '#eef4f7'); });
        } else if (z < 0.7) { r(x, y + 1, 5, 2, '#6b737e'); r(x, y, 4, 2, '#f7fbfd'); r(x + 5, y + 2, 2, 1, 'rgba(30,45,65,.25)'); }
        else if (z < 0.9) { r(x, y, 7, 1, '#f7fbfd'); r(x + 2, y + 1, 7, 1, '#b7c7d3'); }
        continue;
      }
      if (city) {
        if (z < 0.6) for (let j = 0; j < 7; j++) r(x + hash(i, j, 67) * 11, y + hash(i, j, 68) * 7, 1 + j % 3, 1 + j % 2, ['#5d554d', '#776d62', '#c0b6a6'][j % 3]);
        else if (z < 0.72) { r(x + 1, y + 7, 17, 2, 'rgba(20,14,10,.3)'); r(x, y, 16, 8, '#17120f'); r(x + 1, y + 1, 14, 6, ['#6e4a38', '#4d5b60', '#726a4a'][i % 3]); r(x + 4, y + 1, 2, 6, '#262322'); r(x + 10, y + 1, 2, 6, '#262322'); r(x + 1, y + 1, 14, 1, '#8d8072'); } // burnt-out car
        else if (z < 0.84) { r(x, y, 9, 5, 'rgba(25,20,18,.35)'); r(x + 2, y + 1, 5, 3, 'rgba(25,20,18,.4)'); }
        continue;
      }
      if (z < 0.36) { r(x + 1, y + 2, 4, 1, 'rgba(40,20,10,.3)'); r(x, y, 4, 2, '#8b6d57'); r(x, y, 3, 1, '#b8977c'); }
      else if (z < 0.72) { [[0, 2, 1, 3], [2, 0, 1, 5], [4, 1, 1, 4], [6, 3, 1, 2]].forEach(q => r(x + q[0], y + q[1], q[2], q[3], q[0] % 4 ? '#8f8a45' : '#6f7238')); }
      else if (z < 0.88) { // cactus
        r(x + 2, y + 9, 9, 2, 'rgba(40,20,10,.3)'); r(x, y, 3, 10, '#4f7a3f'); r(x, y, 1, 10, '#74a558');
        r(x - 3, y + 3, 2, 4, '#4f7a3f'); r(x - 2, y + 6, 2, 1, '#4f7a3f'); r(x + 4, y + 2, 2, 3, '#3d6231'); r(x + 3, y + 5, 2, 1, '#3d6231');
      } else if (z > 0.975) { r(x, y, 4, 3, '#ece2cb'); r(x + 1, y + 1, 1, 1, '#4d3a33'); r(x + 5, y + 1, 6, 1, '#ded2b8'); r(x + 6, y - 1, 1, 5, '#ded2b8'); r(x + 8, y - 1, 1, 5, '#ded2b8'); }
    }
    // glints that will twinkle on the river
    const glints = [];
    for (let i = 0; i < 2600 && glints.length < 420; i++) {
      const x = Math.floor(hash(i, 4, 64) * pw), y = Math.floor(hash(i, 5, 65) * ph);
      if (wet(K(x, y)) && K(x, y) !== T.BRIDGE && wet(K(x + 6, y)) && K(x + 6, y) !== T.BRIDGE) glints.push([x, y, hash(i, 6, 66)]);
    }
    // small overview for the minimap
    const mini = canvas(W, H), mg = mini.getContext('2d');
    mg.imageSmoothingEnabled = true; mg.drawImage(c, 0, 0, W, H);
    return { ground: c, mini, glints };
  };
})();
