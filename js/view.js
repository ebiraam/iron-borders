// Iron Borders - drawing the battlefield. Everyone (host too) draws from snapshots.
(function () {
  'use strict';
  const IB = window.IB, SP = IB.SPRITE, DELAY = 130;
  const mix = (a, b, f) => a + (b - a) * f;
  const mixAng = (a, b, f) => { let d = ((b - a + 384) & 255) - 128; return a + d * f; };

  class View {
    constructor(canvas, map, me, players) {
      this.cv = canvas; this.g = canvas.getContext('2d', { alpha: false });
      this.low = IB.canvas(8, 8); this.l = this.low.getContext('2d', { alpha: false });
      this.map = map; this.me = me; this.players = players;
      const art = IB.paintMap(map);
      this.ground = art.ground; this.mini = art.mini; this.glints = art.glints;
      this.gg = this.ground.getContext('2d');
      this.cam = { x: map.pw / 2, y: map.ph / 2 }; this.zoom = 3; this.zf = 3;
      this.snaps = []; this.offset = null; this.queue = [];
      this.units = new Map(); this.selected = new Set();
      this.pings = []; this.zones = []; this.alerts = []; this.flash = 0; this.steady = false; this.lastAlert = null;
      this.blds = new Map(); this.selB = 0; this.hoverB = 0; this.ghost = null; this.state = null; this.shown = null;
      this.depots = map.depots.map(d => Object.assign({}, d)); this.alarm = 0;
      // Fog of war, one cell per 4 x 4 pixels: 0 unknown, 1 explored, 2 in sight now
      this.fw = map.pw / 4; this.fh = map.ph / 4; this.seen = new Uint8Array(this.fw * this.fh);
      this.fog = IB.canvas(this.fw, this.fh); this.fg = this.fog.getContext('2d'); this.fi = this.fg.createImageData(this.fw, this.fh);
      for (let i = 0; i < this.fi.data.length; i += 4) { this.fi.data[i] = 18; this.fi.data[i + 1] = 14; this.fi.data[i + 2] = 13; this.fi.data[i + 3] = 255; }
      this.parts = []; this.shots = []; this.tracks = []; this.marks = []; this.memo = new Map();
      this.box = null; this.hover = 0; this.winner = null; this.shake = 0;
      this.nation = {}; players.forEach(p => { this.nation[p.id] = p.nation; }); this.nation[5] = this.nation[IB.NEUTRAL] = 5;
      this.team = {}; players.forEach(p => { this.team[p.id] = p.team; }); this.team[5] = 99; this.team[IB.NEUTRAL] = 98;
      this.resize();
    }
    resize() {
      this.dpr = window.devicePixelRatio || 1;
      this.w = window.innerWidth; this.h = window.innerHeight;
      this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
      this.setZoom(this.zf);
    }
    setZoom(z, sx, sy) {
      const p = sx === undefined ? null : this.world(sx, sy);
      const lo = Math.max(1, Math.round(1.5 * this.dpr)), hi = Math.round(6 * this.dpr);
      this.zf = Math.max(lo, Math.min(hi, z)); this.zoom = Math.round(this.zf);
      this.vw = this.cv.width / this.zoom; this.vh = this.cv.height / this.zoom;
      this.low.width = Math.ceil(this.vw) + 1; this.low.height = Math.ceil(this.vh) + 1;
      if (p) { const q = this.world(sx, sy); this.cam.x += p.x - q.x; this.cam.y += p.y - q.y; }
      this.clamp();
    }
    clamp() {
      const ax = Math.min(this.vw / 2 - 30, this.map.pw / 2), ay = Math.min(this.vh / 2 - 30, this.map.ph / 2);
      this.cam.x = Math.max(ax, Math.min(this.map.pw - ax, this.cam.x));
      // extra room at the bottom so the interface never hides units
      this.cam.y = Math.max(ay, Math.min(this.map.ph - ay + Math.min(80, this.vh * 0.25), this.cam.y));
    }
    world(sx, sy) { return { x: sx * this.dpr / this.zoom + this.cam.x - this.vw / 2, y: sy * this.dpr / this.zoom + this.cam.y - this.vh / 2 }; }
    pan(dx, dy) { this.cam.x += dx; this.cam.y += dy; this.clamp(); }
    // Louder when close to the middle of the screen
    sfx(name, x, y, v) {
      if (!this.onSound) return;
      const dx = x - this.cam.x, dy = y - this.cam.y, far = Math.max(0, Math.hypot(dx, dy) - this.vw * 0.35) / (this.vw * 0.9);
      this.onSound(name, (v || 1) * Math.max(0, 1 - far), dx / this.vw);
    }
    warn(x, y) { // red marker on the minimap
      const now = performance.now();
      if (this.alerts.some(a => now - a.at < 6000 && Math.hypot(a.x - x, a.y - y) < 200)) return;
      this.alerts.push({ x, y, at: now }); this.lastAlert = { x, y }; if (this.alerts.length > 6) this.alerts.shift();
    }
    foe(o) { return o !== IB.NEUTRAL && this.team[o] !== this.team[this.me]; }

    // ---- incoming data ----
    snapshot(buf) {
      const s = IB.readSnapshot(buf); s.time = s.tick * IB.TICK_MS;
      const off = performance.now() - s.time;
      if (this.offset === null || Math.abs(off - this.offset) > 600) this.offset = off;
      else this.offset += (off - this.offset) * (off < this.offset ? 0.2 : 0.03);
      this.snaps.push(s);
      if (this.snaps.length > 30) this.snaps.shift();
    }
    addEvents(tick, list) { list.forEach(e => this.queue.push({ time: tick * IB.TICK_MS, e })); }

    // ---- fog of war and buildings, updated with every snapshot ----
    recall(text) { // explored ground, sent again after a reload: runs of 0 and 1, one per tile
      let i = 0;
      text.split(',').forEach(r => {
        const n = +r.slice(1) || 0;
        if (r[0] === '1') for (let k = i; k < i + n; k++) { const x = k % this.map.W * 4, y = Math.floor(k / this.map.W) * 4; for (let j = 0; j < 4; j++) this.seen.fill(1, (y + j) * this.fw + x, (y + j) * this.fw + x + 4); }
        i += n;
      });
    }
    look(s) {
      const S = this.seen, W = this.fw, H = this.fh, team = this.team[this.me];
      if (this.state && this.state.spec) S.fill(2);
      else for (let i = 0; i < S.length; i++) if (S[i] === 2) S[i] = 1;
      const see = (cx, cy, r) => {
        for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(H - 1, cy + r); y++) {
          const w = Math.sqrt(r * r - (y - cy) * (y - cy));
          S.fill(2, y * W + Math.max(0, Math.ceil(cx - w)), y * W + Math.min(W - 1, Math.floor(cx + w)) + 1);
        }
      };
      s.units.forEach(u => { if (this.team[u.owner] === team) see(u.x / 4, u.y / 4, IB.UNITS[u.type].sight / 4); });
      s.blds.forEach(b => { const d = IB.BUILDINGS[b.type]; if (this.team[b.owner] === team) see((b.tx + d.w / 2) * 4, (b.ty + d.h / 2) * 4, (b.done ? d.sight : Math.min(60, d.sight)) / 4); });
      const radius = IB.POWERS.scan.radius / 4; ((this.state && this.state.sc) || []).forEach(q => see(q[0] / 4, q[1] / 4, radius));
      const px = this.fi.data;
      for (let i = 0; i < S.length; i++) { const want = S[i] === 2 ? 0 : S[i] ? 118 : 255, a = px[i * 4 + 3]; if (a !== want) px[i * 4 + 3] = Math.abs(a - want) < 45 ? want : a + (want > a ? 45 : -45); }
      this.fg.putImageData(this.fi, 0, 0);

      const now = performance.now();
      s.blds.forEach((b, id) => {
        const o = this.blds.get(id), d = IB.BUILDINGS[b.type];
        b.x = (b.tx + d.w / 2) * 16; b.y = (b.ty + d.h / 2) * 16; b.gun = o ? o.gun : b.tdir; b.hit = o ? o.hit : -1e9; b.zap = o ? o.zap : -1e9; if (o && d.dome && b.tdir < o.tdir - 1) b.zap = now;
        if (o && b.hp < o.hp - 0.001) { b.hit = now; if (b.owner === this.me && !d.wall) { this.alarm = now; this.warn(b.x, b.y); } }
        this.blds.set(id, b);
      });
      this.walls = new Set(); this.blds.forEach(b => { if (IB.BUILDINGS[b.type].wall) this.walls.add(b.tx + b.ty * 256); });
      // Enemy buildings stay on the map as last seen, until we can see that they are gone
      this.blds.forEach((b, id) => {
        if (s.blds.has(id)) return;
        if (this.team[b.owner] === team || this.inSight(b.x, b.y)) { this.blds.delete(id); if (this.selB === id) this.selB = 0; } else b.old = true;
      });
    }
    cellAt(x, y) { const i = Math.floor(x / 4), j = Math.floor(y / 4); return i < 0 || j < 0 || i >= this.fw || j >= this.fh ? 0 : this.seen[j * this.fw + i]; }
    inSight(x, y) { return this.cellAt(x, y) === 2; }
    known(tx, ty) { return this.cellAt(tx * 16 + 8, ty * 16 + 8) > 0; }
    setState(s) { this.state = s; s.d.forEach((n, i) => { if (n >= 0) this.depots[i].amt = n; }); }

    blend() {
      if (!this.snaps.length) return;
      const now = performance.now() - this.offset - DELAY, S = this.snaps;
      while (S.length > 2 && S[1].time <= now) S.shift();
      const a = S[0], b = S[1] || a, f = b === a ? 0 : Math.max(0, Math.min(1, (now - a.time) / (b.time - a.time)));
      const cur = f >= 1 ? b : a, out = new Map();
      if (cur !== this.shown) { this.shown = cur; this.look(cur); }
      cur.units.forEach((u, id) => {
        const p = a.units.get(id) || u, n = b.units.get(id) || u;
        out.set(id, { id, type: u.type, owner: u.owner, x: mix(p.x, n.x, f), y: mix(p.y, n.y, f), dir: mixAng(p.dir, n.dir, f), tdir: mixAng(p.tdir, n.tdir, f),
          hp: n.hp, moving: p.moving || n.moving, full: u.full, fly: u.fly, rank: u.rank, busy: u.busy, alt: (this.memo.get(id) || {}).alt || 0 });
      });
      this.units = out;
      this.selected.forEach(id => { if (!out.has(id)) this.selected.delete(id); });
      while (this.queue.length && this.queue[0].time <= now) this.play(this.queue.shift().e);
    }

    // ---- effects ----
    puff(n, x, y, o) {
      if (this.parts.length > 1400) return;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, v = Math.random() * (o.v || 0);
        this.parts.push({ x: x + (Math.random() - 0.5) * (o.r || 0), y: y + (Math.random() - 0.5) * (o.r || 0), vx: Math.cos(a) * v + (o.vx || 0), vy: Math.sin(a) * v + (o.vy || 0),
          g: o.g || 0, t: 0, life: o.life * (0.6 + Math.random() * 0.6), s: o.s || 1, grow: o.grow || 0, c: o.c });
      }
    }
    boom(x, y, k) {
      this.sfx(k > 1.7 ? 'boom' : 'hit', x, y, Math.min(1, 0.45 + k * 0.22));
      this.puff(8 * k, x, y, { v: 34 * k, life: 0.42, s: 3, r: 5 * k, c: FIRE });
      this.puff(5 * k, x, y, { v: 80 * k, life: 0.45, s: 1, g: 90, c: SPARK });
      this.puff(4 * k, x, y, { v: 10 * k, vy: -13, life: 1.3, s: 2, grow: 3, r: 7 * k, c: SMOKE });
    }
    scorch(x, y, r) {
      const g = this.gg;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const q = Math.hypot(i, j * 1.25) / r, X = Math.round(x + i), Y = Math.round(y + j);
        if (q < 1 && Math.random() > q * q * 0.9) { g.fillStyle = 'rgba(28,18,14,' + (0.34 * (1 - q) + 0.08) + ')'; g.fillRect(X, Y, 1, 1); }
      }
    }
    play(e) {
      if (e[0] === 'f') {
        const [, w, , x, y, tx, ty, ms, tid] = e, a = Math.atan2(ty - y, tx - x), cx = Math.cos(a), cy = Math.sin(a);
        this.sfx(w, w === 'rain' ? tx : x, w === 'rain' ? ty : y, w === 'bullet' || w === 'flak' ? 0.5 : 0.8);
        this.shots.push({ w, x, y, tx, ty, t: 0, d: Math.max(0.06, ms / 1000), tid, tr: 0 });
        if (w === 'rain' || w === 'bomb') { /* no muzzle flash */ }
        else if (w === 'bullet' || w === 'flak' || w === 'snipe') this.puff(w === 'snipe' ? 3 : 1, x, y, { v: w === 'snipe' ? 20 : 0, life: 0.07, s: 2, c: SPARK });
        else {
          this.puff(w === 'arty' ? 9 : 5, x, y, { v: 22, vx: cx * 40, vy: cy * 40, life: 0.16, s: 2, c: FIRE });
          this.puff(3, x, y, { v: 8, vx: cx * 10, vy: cy * 10 - 6, life: 0.7, s: 2, grow: 2, c: SMOKE });
        }
      } else if (e[0] === 'd') {
        const [, type, owner, x, y, dir, fly] = e, d = IB.UNITS[type];
        if (fly) { this.boom(x, y - 14, 1.6); this.puff(14, x, y - 14, { v: 60, g: 150, life: 0.9, s: 2, c: ['#3a3634', IB.NATIONS[this.nation[owner]].c[1], '#2a2726'] }); }
        if (d.vehicle) {
          this.boom(x, y, d.key === 'main' ? 2.4 : 1.8); this.scorch(x, y, 13);
          this.puff(9, x, y, { v: 70, g: 120, life: 0.8, s: 2, c: ['#3a3634', '#57504b', '#2a2726'] });
          const s = IB.sheet(type, this.nation[owner]), t = IB.canvas(SP, SP), g = t.getContext('2d');
          g.drawImage(s.body, (Math.round(dir / 8) & 31) * SP, 0, SP, SP, 0, 0, SP, SP);
          g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(24,18,17,.78)'; g.fillRect(0, 0, SP, SP);
          this.gg.drawImage(t, Math.round(x - SP / 2), Math.round(y - SP / 2));
          this.shake = Math.max(this.shake, this.visible(x, y) ? 2.5 : 0);
        } else {
          this.puff(5, x, y, { v: 22, life: 0.35, s: 1, c: ['#c9a06d', '#8a6a48'] });
          const g = this.gg, X = Math.round(x), Y = Math.round(y);
          g.fillStyle = '#4a4234'; g.fillRect(X - 4, Y + 2, 7, 2); g.fillStyle = IB.NATIONS[this.nation[owner]].c[2]; g.fillRect(X - 2, Y + 2, 4, 2);
        }
      } else if (e[0] === 'x') {
        const [, type, , tx, ty, sold] = e, d = IB.BUILDINGS[type], w = d.w * 16, h = d.h * 16;
        this.sfx(sold || d.wall ? 'place' : 'crumble', tx * 16 + w / 2, ty * 16 + h / 2);
        for (let i = 0; i < d.w * d.h; i++) {
          if (d.wall && !sold) { this.puff(10, tx * 16 + 8, ty * 16 + 6, { v: 40, g: 90, life: 0.7, s: 2, c: ['#aba397', '#7b7469', '#4d4841'] }); this.puff(4, tx * 16 + 8, ty * 16 + 8, { v: 14, life: 0.8, s: 2, grow: 3, c: DUST }); break; }
          const x = tx * 16 + Math.random() * w, y = ty * 16 + Math.random() * h;
          if (sold) this.puff(5, x, y, { v: 16, life: 0.8, s: 2, grow: 3, c: DUST }); else { this.boom(x, y, 1.6); this.scorch(x, y, 12); }
        }
        if (!sold && !d.derrick) {
          const cs = ['#4b4540', '#6b635a', '#2c2826', '#857a6c'];
          for (let i = 0; i < w * h / 26; i++) { this.gg.fillStyle = cs[i & 3]; this.gg.fillRect(Math.round(tx * 16 + 2 + Math.random() * (w - 8)), Math.round(ty * 16 + 2 + Math.random() * (h - 6)), 2 + (i % 4), 2 + (i % 3)); }
          this.puff(24, tx * 16 + w / 2, ty * 16 + h / 2, { v: 95, g: 130, life: 1, s: 2, c: ['#6b635a', '#4b4540', '#2c2826'] });
          this.shake = Math.max(this.shake, !d.wall && this.visible(tx * 16 + w / 2, ty * 16 + h / 2) ? 5 : 0);
        }
      } else if (e[0] === 'p') { this.pings.push({ x: e[2], y: e[3], t: 0, c: IB.NATIONS[this.nation[e[1]]].c[0] }); if (this.onPing) this.onPing(e[1]);
      } else if (e[0] === 'q') { this.zones.push({ x: e[3], y: e[4], r: e[5], t: 0, d: e[6] / 1000 }); this.sfx('siren', e[3], e[4], 0.7);
      } else if (e[0] === 'n') { this.zones.push({ x: e[2], y: e[3], r: IB.POWERS.nuke.radius, t: 0, d: e[4] / 1000, nuke: true }); this.warn(e[2], e[3]); if (this.onNuke) this.onNuke(e[1]);
      } else if (e[0] === 'k') { this.blast(e[1], e[2]);
      } else if (e[0] === 'm') { if (this.onSilo) this.onSilo(e[1], e[2]);
      } else if (e[0] === 'c') { if (this.onCapture) this.onCapture(e[1], e[2], e[3]);
      } else if (e[0] === 'g') { if (this.onGift) this.onGift(e[1], e[2], e[3]);
      } else if (e[0] === 'o') { if (this.onOut) this.onOut(e[1]);
      } else if (e[0] === 'w') { this.winner = e[1]; if (this.onWin) this.onWin(e[1], e[2], e[3]); }
    }
    blast(x, y) { // the big missile
      this.sfx('nuke', x, y, 1.4); if (this.onSound) this.onSound('nuke', 0.35, 0);
      const near = this.visible(x, y); this.flash = near ? 1 : 0.25; this.shake = Math.max(this.shake, near ? 16 : 5);
      this.zones.push({ x, y, r: IB.POWERS.nuke.radius * 1.5, t: 0, d: 0.9, ring: true });
      this.puff(130, x, y, { v: 170, life: 0.9, s: 5, grow: 3, r: 30, c: FIRE });
      this.puff(90, x, y, { v: 60, vy: -46, life: 2.4, s: 6, grow: 7, r: 40, c: ['#ffcf6b', '#e2702a', '#8a4a35', '#5a4a45', '#453f3c'] });
      this.puff(70, x, y - 40, { v: 46, vy: -34, life: 3.4, s: 6, grow: 9, r: 36, c: ['#8a5a45', '#6a5a52', '#554e4a', '#453f3c'] });
      this.puff(60, x, y, { v: 210, g: 160, life: 1.4, s: 2, c: ['#6b635a', '#4b4540', '#2c2826'] });
      this.scorch(x, y, 58); for (let i = 0; i < 7; i++) this.scorch(x + (Math.random() - 0.5) * 120, y + (Math.random() - 0.5) * 90, 18);
    }
    visible(x, y) { return Math.abs(x - this.cam.x) < this.vw / 2 + 20 && Math.abs(y - this.cam.y) < this.vh / 2 + 20; }
    mark(x, y, attack) { this.marks.push({ x, y, t: 0, c: attack ? '#ff5b3d' : '#a8f06a' }); }

    // ---- one frame ----
    draw(dt) {
      this.blend();
      const l = this.l, W = this.low.width, H = this.low.height;
      let left = this.cam.x - this.vw / 2, topY = this.cam.y - this.vh / 2;
      if (this.shake > 0.1 && this.steady) this.shake = 0;
      if (this.shake > 0.1) { left += (Math.random() - 0.5) * this.shake; topY += (Math.random() - 0.5) * this.shake; this.shake *= Math.pow(0.002, dt); }
      const ox = Math.floor(left), oy = Math.floor(topY), time = performance.now() / 1000;
      l.setTransform(1, 0, 0, 1, 0, 0); l.imageSmoothingEnabled = false; l.globalAlpha = 1;
      l.fillStyle = '#1b1614'; l.fillRect(0, 0, W, H);
      l.translate(-ox, -oy);
      l.drawImage(this.ground, 0, 0);
      l.fillStyle = '#bfe3e0';
      for (const [x, y, p] of this.glints) {
        const s = Math.sin(time * 1.3 + p * 40);
        if (s > 0.35 && x > ox - 8 && x < ox + W && y > oy && y < oy + H) l.fillRect(x + Math.floor(s * 3), y, s > 0.8 ? 4 : 2, 1);
      }

      // track marks
      const list = [...this.units.values()], keep = [];
      for (const k of this.tracks) {
        k.t += dt; if (k.t > 14) continue; keep.push(k);
        l.globalAlpha = 0.3 * (1 - k.t / 14); l.fillStyle = '#4a2f1c';
        l.fillRect(k.x, k.y, 2, 2); l.fillRect(k.x2, k.y2, 2, 2);
      }
      l.globalAlpha = 1; this.tracks = keep.length > 2600 ? keep.slice(-2600) : keep;
      const memo = new Map();
      for (const u of list) {
        const d = IB.UNITS[u.type], m = this.memo.get(u.id) || { x: u.x, y: u.y, walk: 0, hp: u.hp, hit: 9, alt: u.fly ? 14 : 0, rank: u.rank };
        const up = u.fly ? 14 : 0; m.alt += Math.max(-dt * 26, Math.min(dt * 26, up - m.alt)); u.alt = m.alt;
        if (u.rank > m.rank) this.puff(14, u.x, u.y - u.alt - 6, { v: 30, vy: -16, life: 0.8, s: 1, c: ['#fff3b8', '#ffd35c', '#e0a526'] });
        m.rank = u.rank;
        if (u.busy && Math.random() < dt * 14) this.puff(2, u.x + Math.cos(u.dir / 41) * 8, u.y + Math.sin(u.dir / 41) * 8, { v: 26, g: 70, life: 0.3, s: 1, c: SPARK });
        const gone = Math.hypot(u.x - m.x, u.y - m.y);
        if (u.hp < m.hp) { m.hit = 0; if (u.owner === this.me && !this.visible(u.x, u.y)) this.warn(u.x, u.y); }
        if (m.type !== undefined && m.type !== u.type) { this.puff(16, u.x, u.y - u.alt, { v: 34, life: 0.5, s: 2, grow: 2, c: DUST }); this.sfx('morph', u.x, u.y); }
        m.type = u.type;
        m.hp = u.hp; m.hit += dt;
        if (d.air) {
          m.x = u.x; m.y = u.y;
          if (d.jet && u.fly && this.visible(u.x, u.y) && Math.random() < dt * 40) { const a = u.dir / 256 * 6.283; this.puff(1, u.x - Math.cos(a) * 16, u.y - u.alt - Math.sin(a) * 16, { v: 2, life: 0.35, s: 2, c: ['#ffd35c', '#c9c2b8', '#a8a199'] }); }
        } else if (d.mech) { m.walk += gone; m.x = u.x; m.y = u.y;
        } else if (d.vehicle && gone > 3) {
          const a = u.dir / 256 * 6.283, sx = -Math.sin(a) * (d.r - 2), sy = Math.cos(a) * (d.r - 2);
          this.tracks.push({ x: Math.round(u.x + sx), y: Math.round(u.y + sy), x2: Math.round(u.x - sx), y2: Math.round(u.y - sy), t: 0 });
          if (Math.random() < 0.3 && this.visible(u.x, u.y)) this.puff(1, u.x - Math.cos(a) * d.r, u.y - Math.sin(a) * d.r, { v: 5, life: 0.6, s: 1, grow: 3, c: DUST });
          m.x = u.x; m.y = u.y;
        } else if (!d.vehicle && gone > 0.01) { m.walk += gone; m.x = u.x; m.y = u.y; }
        if (d.hacker && u.busy && Math.random() < dt * 5) this.puff(1, u.x, u.y - 9, { v: 3, vy: -14, life: 0.9, s: 1, c: ['#7dff9a', '#3fae5c'] });
        if (d.vehicle && u.hp < 0.45 && Math.random() < dt * 7 * (1 - u.hp)) this.puff(1, u.x, u.y - 3 - u.alt, { v: 4, vy: -14, life: 1.1, s: 2, grow: 3, c: SMOKE });
        u.walk = m.walk; u.hit = m.hit; memo.set(u.id, m);
      }
      this.memo = memo;

      this.drawRally(l);
      ((this.state && this.state.c) || []).forEach(([x, y]) => { // supply crates
        const X = Math.round(x) - 6, Y = Math.round(y) - 7, on = Math.sin(time * 4 + x) > 0.2; l.fillStyle = 'rgba(20,12,8,.35)'; l.fillRect(X + 2, Y + 10, 13, 4);
        l.fillStyle = '#17120f'; l.fillRect(X - 1, Y - 1, 14, 14); l.fillStyle = '#c79a58'; l.fillRect(X, Y, 12, 12); l.fillStyle = '#e2bb7c'; l.fillRect(X, Y, 12, 2); l.fillStyle = '#8a6330'; l.fillRect(X, Y + 5, 12, 2); l.fillRect(X + 5, Y, 2, 12);
        l.fillStyle = on ? '#fff3b8' : '#ffd35c'; l.fillRect(X + 4, Y + 4, 4, 4);
      });
      for (const u of list) if (this.selected.has(u.id)) this.ring(l, u, '#b7ff7a');
      const h = this.units.get(this.hover);
      if (h && !this.selected.has(h.id)) this.ring(l, h, this.foe(h.owner) ? '#ff6a4d' : '#ffffff');

      const all = list.filter(u => !IB.UNITS[u.type].air), sky = list.filter(u => IB.UNITS[u.type].air).sort((a, b) => a.y - b.y);
      this.blds.forEach(b => all.push(b)); this.depots.forEach(d => { if (d.amt > 0) all.push(d); });
      const depth = o => (o.b ? (o.ty + IB.BUILDINGS[o.type].h) * 16 - 9 : o.w ? (o.y + o.h) * 16 - 9 : o.y);
      all.sort((a, b) => depth(a) - depth(b));
      for (const u of all) {
        if (u.b) { this.drawHouse(l, u, dt); continue; }
        if (u.w) { l.drawImage(IB.pile(Math.min(4, Math.floor(u.amt / 4000))), u.x * 16 - IB.OFF.x, u.y * 16 - IB.OFF.y); continue; }
        if (!this.visible(u.x, u.y)) continue;
        const s = IB.sheet(u.type, this.nation[u.owner]);
        if (s.man) {
          const f = u.moving ? 1 + (Math.floor(u.walk / 4) & 1) : 0, d = Math.round(u.dir / 32) & 7;
          l.drawImage(s.man, (d * 3 + f) * 16, 0, 16, 16, Math.round(u.x - 8), Math.round(u.y - 9), 16, 16);
        } else {
          const x = Math.round(u.x - SP / 2), y = Math.round(u.y - SP / 2);
          const step = IB.UNITS[u.type].mech && u.moving ? Math.round(Math.sin(u.walk / 4.5) * 2) : 0, face = u.dir / 256 * 6.283; // a mech sways as it walks
          l.drawImage(s.body, (Math.round(u.dir / 8) & 31) * SP, 0, SP, SP, x + Math.round(Math.cos(face) * step), y + Math.round(Math.sin(face) * step), SP, SP);
          if (s.turret && (!IB.UNITS[u.type].truck || u.full)) l.drawImage(s.turret, (Math.round(u.tdir / 8) & 31) * SP, 0, SP, SP, x, y - 1 - (IB.UNITS[u.type].mech ? 2 + Math.abs(step >> 1) : 0), SP, SP);
        }
      }
      this.drawDomes(l, time);
      for (const u of sky) if (this.visible(u.x, u.y)) l.drawImage(IB.sheet(u.type, this.nation[u.owner]).shade, (Math.round(u.dir / 8) & 31) * SP, 0, SP, SP, Math.round(u.x - SP / 2 + 2 + u.alt * 0.5), Math.round(u.y - SP / 2 + 2 + u.alt * 0.4), SP, SP);
      for (const u of sky) if (this.visible(u.x, u.y)) this.drawPlane(l, u, time);
      this.drawShots(l, dt);
      this.parts = this.parts.filter(p => {
        p.t += dt; if (p.t > p.life) return false;
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2 * dt; if (!p.g) p.vy *= 1 - 1.4 * dt;
        const f = p.t / p.life, s = Math.round(p.s + p.grow * f);
        l.globalAlpha = p.grow ? 0.55 * (1 - f) : 1; l.fillStyle = p.c[Math.floor(f * p.c.length)];
        l.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
        return true;
      });
      l.globalAlpha = 1;
      l.drawImage(this.fog, 0, 0, this.map.pw, this.map.ph);
      this.drawGhost(l); this.drawZones(l, dt); this.drawAim(l);
      this.pings = this.pings.filter(p => {
        p.t += dt; const x = Math.round(p.x), y = Math.round(p.y);
        for (const s of [0, 0.5]) { const r = Math.round(((p.t + s) % 1) * 26) + 2; l.globalAlpha = 1 - ((p.t + s) % 1); l.fillStyle = p.c; l.fillRect(x - r, y - r, r * 2, 2); l.fillRect(x - r, y + r - 2, r * 2, 2); l.fillRect(x - r, y - r, 2, r * 2); l.fillRect(x + r - 2, y - r, 2, r * 2); }
        l.globalAlpha = 1; l.fillStyle = '#17120f'; l.fillRect(x - 3, y - 3, 7, 7); l.fillStyle = p.c; l.fillRect(x - 2, y - 2, 5, 5);
        return p.t < 6;
      });
      for (const u of list) if (u.rank && this.visible(u.x, u.y)) { // experience: one to three gold chevrons
        const d = IB.UNITS[u.type], X = Math.round(u.x + d.r * 0.7), Y = Math.round(u.y - u.alt - d.r + 1);
        for (let i = 0; i < u.rank; i++) { l.fillStyle = '#17120f'; l.fillRect(X - 1, Y - i * 3 - 1, 7, 4); l.fillStyle = '#ffd35c'; l.fillRect(X + 2, Y - i * 3, 1, 1); l.fillRect(X + 1, Y - i * 3 + 1, 3, 1); l.fillRect(X, Y - i * 3 + 2, 1, 1); l.fillRect(X + 4, Y - i * 3 + 2, 1, 1); }
      }
      for (const u of list) if (this.selected.has(u.id) || u.id === this.hover || u.hit < 3) this.bar(l, u);
      const now = performance.now();
      this.blds.forEach(b => {
        const d = IB.BUILDINGS[b.type], on = b.id === this.selB, hov = b.id === this.hoverB, w = d.w * 16 - 8, x = b.tx * 16 + 4, y = b.ty * 16 - 16;
        if (on) this.frame(l, b, '#b7ff7a'); else if (hov) this.frame(l, b, this.foe(b.owner) ? '#ff6a4d' : '#ffffff');
        if (!on && !hov && b.done && now - b.hit > 4000) return;
        const v = b.done ? b.hp : b.prog;
        l.fillStyle = '#16110f'; l.fillRect(x - 1, y - 1, w + 2, 5);
        l.fillStyle = !b.done ? '#e6b93b' : v > 0.6 ? '#7ddc4a' : v > 0.3 ? '#f2c53d' : '#ee4b32'; l.fillRect(x, y, Math.max(1, Math.round(w * v)), 3);
      });
      this.marks = this.marks.filter(m => {
        m.t += dt; const r = Math.round(8 - m.t * 14); if (r < 1) return false;
        l.fillStyle = m.c; const x = Math.round(m.x), y = Math.round(m.y);
        [[-r, -r, 1, 1], [r, -r, -1, 1], [-r, r, 1, -1], [r, r, -1, -1]].forEach(([a, b, p, q]) => { l.fillRect(x + a + (p < 0 ? -2 : 0), y + b, 3, 1); l.fillRect(x + a, y + b + (q < 0 ? -2 : 0), 1, 3); });
        return true;
      });

      const g = this.g, z = this.zoom;
      g.imageSmoothingEnabled = false;
      g.drawImage(this.low, -Math.round((left - ox) * z), -Math.round((topY - oy) * z), W * z, H * z);
      if (this.flash > 0.01) { g.fillStyle = 'rgba(255,250,232,' + Math.min(0.95, this.flash) + ')'; g.fillRect(0, 0, this.cv.width, this.cv.height); this.flash *= Math.pow(0.12, dt); }
      if (this.box) {
        const b = this.box, r = this.dpr, x = Math.min(b.x0, b.x1) * r, y = Math.min(b.y0, b.y1) * r, w = Math.abs(b.x1 - b.x0) * r, q = Math.abs(b.y1 - b.y0) * r;
        g.fillStyle = 'rgba(183,255,122,.12)'; g.fillRect(x, y, w, q); g.strokeStyle = '#b7ff7a'; g.lineWidth = Math.max(1, r); g.strokeRect(x, y, w, q);
      }
    }
    circle(l, x, y, r, c, gap) { l.fillStyle = c; const n = Math.round(r * 4); for (let i = 0; i < n; i++) if (!gap || i % gap < gap / 2) { const a = i / n * 6.2832; l.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1, 1); } }
    disc(l, x, y, r, c) { l.fillStyle = c; for (let j = -r; j <= r; j += 2) { const w = Math.round(Math.sqrt(r * r - j * j)); l.fillRect(Math.round(x) - w, Math.round(y + j), w * 2, 2); } }
    drawDomes(l, time) {
      const now = performance.now();
      this.blds.forEach(b => {
        const d = IB.BUILDINGS[b.type];
        if (!d.dome || !b.done || b.tdir < 1 || Math.abs(b.x - this.cam.x) > this.vw / 2 + d.radius || Math.abs(b.y - this.cam.y) > this.vh / 2 + d.radius) return;
        const zap = Math.max(0, 1 - (now - b.zap) / 260), e = b.tdir / 255;
        this.disc(l, b.x, b.y, d.radius, 'rgba(140,225,255,' + (0.05 + 0.05 * e + zap * 0.2) + ')');
        this.circle(l, b.x, b.y, d.radius, 'rgba(190,240,255,' + (0.35 + 0.45 * e) + ')'); this.circle(l, b.x, b.y, d.radius - 2, 'rgba(120,205,240,.35)', 6);
        const q = (time * 0.5 + b.id * 0.3) % 1; this.circle(l, b.x, b.y, d.radius * q, 'rgba(190,240,255,' + 0.22 * (1 - q) + ')');
      });
      ((this.state && this.state.sc) || []).forEach(([x, y]) => { // our scouting drone
        const R = IB.POWERS.scan.radius, a = time * 1.6, X = Math.round(x + Math.cos(a) * 26), Y = Math.round(y + Math.sin(a) * 16) - 18;
        this.circle(l, x, y, R - 2, 'rgba(183,255,122,.5)', 8); const s = time * 0.7 % 1; this.circle(l, x, y, R * s, 'rgba(183,255,122,' + 0.3 * (1 - s) + ')');
        l.fillStyle = 'rgba(20,12,8,.3)'; l.fillRect(X - 3, Y + 20, 7, 3); l.fillStyle = '#17120f'; l.fillRect(X - 5, Y - 2, 11, 5); l.fillStyle = '#c9c4b8'; l.fillRect(X - 2, Y - 1, 5, 3); l.fillStyle = Math.floor(time * 20) & 1 ? '#efe8d8' : '#6a655c'; l.fillRect(X - 7, Y - 3, 5, 1); l.fillRect(X + 3, Y - 3, 5, 1); l.fillStyle = '#ff5b3d'; l.fillRect(X, Y, 1, 1);
      });
    }
    drawZones(l, dt) { // where rockets or a missile will land
      this.zones = this.zones.filter(z => {
        z.t += dt;
        if (z.ring) { const f = z.t / z.d; for (let i = 0; i < 4; i++) this.circle(l, z.x, z.y, z.r * Math.sqrt(Math.min(1, f)) - i, 'rgba(255,240,200,' + 0.8 * (1 - f) + ')'); return f < 1; }
        const on = Math.floor(z.t * (z.nuke ? 3 : 5)) & 1, c = on ? '#ff4a30' : '#ffb09a';
        this.disc(l, z.x, z.y, z.r, 'rgba(255,60,40,.08)'); this.circle(l, z.x, z.y, z.r, c, 10); this.circle(l, z.x, z.y, z.r - 1, c, 10);
        l.fillStyle = c; for (const [x, y, w, h] of [[-12, 0, 8, 1], [5, 0, 8, 1], [0, -12, 1, 8], [0, 5, 1, 8]]) l.fillRect(Math.round(z.x) + x, Math.round(z.y) + y, w, h);
        const left = z.d - z.t;
        if (z.nuke && left < 1.3 && left > 0) { // the missile comes down
          const y = Math.round(z.y - left * 330), x = Math.round(z.x); l.fillStyle = '#17120f'; l.fillRect(x - 4, y - 30, 9, 28); l.fillStyle = '#e4ddce'; l.fillRect(x - 3, y - 29, 7, 24); l.fillStyle = '#d8432f'; l.fillRect(x - 2, y - 8, 5, 6); l.fillRect(x - 6, y - 32, 3, 8); l.fillRect(x + 4, y - 32, 3, 8);
          this.puff(3, x, y - 32, { v: 10, vy: -30, life: 0.7, s: 3, grow: 3, c: ['#ffd35c', '#ff9a2e', '#8a8178', '#6a625c'] });
        }
        return z.t < z.d;
      });
    }
    drawAim(l) { // circle under the mouse while choosing a target
      const q = this.aim; if (!q || q.x === undefined) return;
      this.disc(l, q.x, q.y, q.r, 'rgba(255,211,92,.12)'); this.circle(l, q.x, q.y, q.r, '#ffd35c'); this.circle(l, q.x, q.y, q.r - 1, '#ffd35c', 8);
    }
    drawPlane(l, u, time) {
      const X = Math.round(u.x), Y = Math.round(u.y - u.alt), key = IB.UNITS[u.type].key;
      if (key === 'bomber' && u.fly) l.globalAlpha = 0.62;
      l.drawImage(IB.sheet(u.type, this.nation[u.owner]).body, (Math.round(u.dir / 8) & 31) * SP, 0, SP, SP, X - SP / 2, Y - SP / 2, SP, SP);
      l.globalAlpha = 1;
      if (key === 'mechair') { const a = u.dir / 256 * 6.283, n = 3 + Math.random() * 5; for (const s of [-3, 3]) for (let i = 0; i < n; i++) { l.fillStyle = i < 2 ? '#fff3b8' : '#ff9a2e'; l.fillRect(Math.round(X - Math.cos(a) * (15 + i) - Math.sin(a) * s) - 1, Math.round(Y - Math.sin(a) * (15 + i) + Math.cos(a) * s) - 1, 2, 2); } }
      if (key !== 'heli') return;
      const spin = time * 23 + u.id; // rotor blades
      l.fillStyle = 'rgba(232,226,210,.13)'; for (let j = -17; j <= 17; j++) { const w = Math.round(Math.sqrt(17.5 * 17.5 - j * j)); l.fillRect(X - w, Y + j, w * 2, 1); }
      for (let k = 0; k < 4; k++) for (let i = 2; i < 18; i++) { l.fillStyle = i > 15 ? '#efe8d8' : '#2a2624'; l.fillRect(Math.round(X + Math.cos(spin + k * 1.571) * i) - 1, Math.round(Y + Math.sin(spin + k * 1.571) * i) - 1, 2, 2); }
    }
    drawHouse(l, b, dt) {
      const d = IB.BUILDINGS[b.type], x = b.tx * 16, y = b.ty * 16, w = d.w * 16, h = d.h * 16;
      if (Math.abs(b.x - this.cam.x) > this.vw / 2 + 50 || Math.abs(b.y - this.cam.y) > this.vh / 2 + 60) return;
      const n = this.nation[b.owner], W = this.walls || new Set(), at = b.tx + b.ty * 256, s = IB.house(b.type, n, d.wall ? W.has(at - 256) + W.has(at + 1) * 2 + W.has(at + 256) * 4 + W.has(at - 1) * 8 : 0), full = s.height, sx = x - IB.OFF.x, sy = y - IB.OFF.y;
      if (!b.done) {
        l.fillStyle = '#7d7567'; l.fillRect(x, y, w, h); l.fillStyle = '#a0968a'; l.fillRect(x + 1, y + 1, w - 2, h - 2);
        const up = Math.round((h + (d.wall ? 8 : 26)) * b.prog), top = IB.OFF.y + h - up;
        l.drawImage(s, 0, top, s.width, full - top, sx, sy + top, s.width, full - top);
        l.fillStyle = '#d3a23a';
        for (let i = 0; i <= w; i += 8) l.fillRect(x + Math.min(i, w - 1), sy + Math.max(0, top - 6), 1, h + IB.OFF.y - Math.max(0, top - 6)); // scaffolding
        l.fillStyle = '#8f6a20'; for (let j = h; j > h - up - 6; j -= 8) l.fillRect(x, y + j - 1, w, 1);
        if (Math.random() < dt * 6) this.puff(2, x + Math.random() * w, y + h - up + Math.random() * 6, { v: 24, life: 0.3, s: 1, g: 60, c: SPARK });
        return;
      }
      l.drawImage(s, sx, sy);
      if (d.weapon) {
        b.gun = mixAng(b.gun, b.tdir, Math.min(1, dt * 12));
        l.drawImage(IB.gun(n, d.key), (Math.round(b.gun / 8) & 31) * SP, 0, SP, SP, Math.round(b.x - SP / 2), Math.round(b.y - SP / 2 - 6), SP, SP);
      }
      if (b.old || !this.inSight(b.x, b.y)) return;
      if (b.hacked) { for (let i = 0; i < 9; i++) { l.fillStyle = i & 1 ? '#7dff9a' : '#1f3b28'; l.fillRect(Math.round(x + Math.random() * (w - 8)), Math.round(y - 10 + Math.random() * h), 3 + Math.random() * 8, 1); } } // screens full of nonsense
      if (d.key === 'power' && !b.low && Math.random() < dt * 5) this.puff(1, x + (Math.random() < 0.5 ? 9 : 23), y - 8, { v: 3, vy: -13, life: 1.8, s: 3, grow: 4, c: ['#d8d2c8', '#c4bdb2'] });
      if (d.derrick && b.owner !== IB.NEUTRAL) { // pumping
        const j = Math.round(Math.sin(performance.now() / 260 + b.id) * 3); l.fillStyle = '#17120f'; l.fillRect(x + 13, y + 6 + j, 6, 5); l.fillStyle = IB.NATIONS[n].c[0]; l.fillRect(x + 14, y + 7 + j, 4, 3);
        if (Math.random() < dt * 3) this.puff(1, x + 26, y + 12, { v: 2, vy: -12, life: 1.3, s: 2, grow: 3, c: SMOKE });
      }
      if (b.cap && Math.floor(performance.now() / 200) & 1) { const X = Math.round(b.x), Y = y - 22; l.fillStyle = '#17120f'; l.fillRect(X - 3, Y - 1, 10, 12); l.fillStyle = '#ffd35c'; l.fillRect(X - 2, Y, 1, 10); l.fillRect(X - 1, Y, 7, 5); } // a flag: being captured
      if (d.key === 'factory' && b.busy && Math.random() < dt * 4) this.puff(1, x + 55, y - 12, { v: 3, vy: -12, life: 1.5, s: 2, grow: 3, c: SMOKE });
      if (b.hp < 0.6 && Math.random() < dt * 9 * (0.9 - b.hp)) this.puff(1, x + 6 + Math.random() * (w - 12), y + Math.random() * h * 0.5, { v: 4, vy: -15, life: 1.5, s: 3, grow: 4, c: SMOKE });
      if (b.hp < 0.35 && Math.random() < dt * 12) this.puff(1, x + 6 + Math.random() * (w - 12), y + 4 + Math.random() * h * 0.5, { v: 5, vy: -14, life: 0.5, s: 3, c: FIRE });
      if (b.low && Math.floor(performance.now() / 500) & 1) { // no power sign
        const X = Math.round(b.x), Y = Math.round(b.y) - 12; l.fillStyle = '#17120f'; l.fillRect(X - 5, Y - 6, 10, 13); l.fillStyle = '#ffd35c';
        [[0, -5, 3], [-1, -3, 3], [-2, -1, 5], [0, 1, 2], [-1, 3, 2]].forEach(q => l.fillRect(X + q[0], Y + q[1], q[2], 2));
      }
      if (b.repair) { l.fillStyle = Math.floor(performance.now() / 300) & 1 ? '#7ddc4a' : '#b7ff7a'; const X = Math.round(b.x), Y = Math.round(b.y) - 4; l.fillRect(X - 1, Y - 4, 3, 9); l.fillRect(X - 4, Y - 1, 9, 3); }
    }
    drawRally(l) {
      const b = this.blds.get(this.selB), r = b && this.state && this.state.r[b.id];
      if (!r) return;
      const y0 = (b.ty + IB.BUILDINGS[b.type].h) * 16, n = Math.hypot(r[0] - b.x, r[1] - y0) / 6; l.fillStyle = '#b7ff7a';
      for (let i = 0; i < n; i++) l.fillRect(Math.round(mix(b.x, r[0], i / n)), Math.round(mix(y0, r[1], i / n)), 2, 1);
      l.fillRect(r[0], r[1] - 11, 1, 12); l.fillRect(r[0] + 1, r[1] - 11, 6, 4);
    }
    problem(type, tx, ty) { return IB.placeProblem({ map: this.map, depots: this.depots, blds: [...this.blds.values()], me: this.me, seen: (x, y) => this.known(x, y) }, type, tx, ty); }
    drawGhost(l) {
      const q = this.ghost;
      if (!q) return;
      const d = IB.BUILDINGS[q.type], x = q.tx * 16, y = q.ty * 16; q.why = this.problem(q.type, q.tx, q.ty);
      if (d.wall) { // a whole line at once
        const f = q.from || { x: q.tx, y: q.ty }, line = IB.wallLine(f.x, f.y, q.tx, q.ty); q.n = 0; q.why = '';
        for (const [i, j] of line) { const bad = this.problem(q.type, i, j); if (bad) q.why = q.why || bad; else q.n++; l.globalAlpha = 0.55; l.fillStyle = bad ? '#ff4a30' : '#8dff5a'; l.fillRect(i * 16 + 1, j * 16 + 1, 14, 14); }
        l.globalAlpha = 1; if (q.n) q.why = '';
        return;
      }
      l.globalAlpha = 0.7; l.drawImage(IB.house(q.type, this.nation[this.me]), x - IB.OFF.x, y - IB.OFF.y);
      l.globalAlpha = 0.4; l.fillStyle = q.why ? '#ff4a30' : '#8dff5a'; l.fillRect(x, y, d.w * 16, d.h * 16); l.globalAlpha = 1;
      for (let i = 0; i <= d.w; i++) l.fillRect(x + i * 16, y, 1, d.h * 16);
      for (let j = 0; j <= d.h; j++) l.fillRect(x, y + j * 16, d.w * 16 + 1, 1);
      if (d.weapon) for (let i = 0; i < 90; i++) l.fillRect(Math.round(x + d.w * 8 + Math.cos(i / 90 * 6.283) * d.range), Math.round(y + d.h * 8 + Math.sin(i / 90 * 6.283) * d.range), 1, 1);
    }
    frame(l, b, c) { // corner marks around a building
      const d = IB.BUILDINGS[b.type], x = b.tx * 16 - 3, y = b.ty * 16 - 3, w = d.w * 16 + 6, h = d.h * 16 + 6; l.fillStyle = c;
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { l.fillRect(x + i * (w - 8), y + j * (h - 1), 8, 1); l.fillRect(x + i * (w - 1), y + j * (h - 8), 1, 8); }
    }
    ring(l, u, c) {
      const r = IB.UNITS[u.type].r + (IB.UNITS[u.type].vehicle ? 3 : 2), x = Math.round(u.x), y = Math.round(u.y - u.alt) + (IB.UNITS[u.type].vehicle ? 0 : 3), n = r * 5;
      l.fillStyle = c;
      for (let i = 0; i < n; i++) { const a = i / n * 6.283; l.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.8), 1, 1); }
    }
    bar(l, u) {
      const d = IB.UNITS[u.type], w = d.vehicle ? 20 : 10, x = Math.round(u.x - w / 2), y = Math.round(u.y - u.alt - d.r - (d.vehicle ? 6 : 7));
      l.fillStyle = '#16110f'; l.fillRect(x - 1, y - 1, w + 2, 4);
      l.fillStyle = u.hp > 0.6 ? '#7ddc4a' : u.hp > 0.3 ? '#f2c53d' : '#ee4b32'; l.fillRect(x, y, Math.max(1, Math.round(w * u.hp)), 2);
    }
    drawShots(l, dt) {
      this.shots = this.shots.filter(s => {
        s.t += dt;
        const f = Math.min(1, s.t / s.d), guided = s.w === 'rocket' || s.w === 'missile' || s.w === 'rain', quick = s.w === 'bullet' || s.w === 'flak' || s.w === 'snipe', t = guided && this.units.get(s.tid);
        if (t) { s.tx = t.x; s.ty = t.y - t.alt; }
        const x = mix(s.x, s.tx, f), y = mix(s.y, s.ty, f);
        if (quick) {
          const b = Math.min(1, f + (s.w === 'snipe' ? 0.9 : 0.35)), n = s.w === 'snipe' ? 40 : 6; l.fillStyle = s.w === 'flak' ? '#ffb35c' : '#ffe9a0';
          for (let i = 0; i < n; i++) l.fillRect(Math.round(mix(s.x, s.tx, f + (b - f) * i / n)), Math.round(mix(s.y, s.ty, f + (b - f) * i / n)), 1, 1);
        } else if (s.w === 'bomb') {
          const Y = Math.round(y), X = Math.round(x), z = 7 - Math.round(f * 3); l.fillStyle = '#17120f'; l.fillRect(X - (z >> 1) - 1, Y - (z >> 1) - 1, z + 2, z + 2); l.fillStyle = '#6a6e78'; l.fillRect(X - (z >> 1), Y - (z >> 1), z, z);
        } else if (s.w === 'arty') {
          const up = Math.sin(f * Math.PI) * Math.min(60, Math.hypot(s.tx - s.x, s.ty - s.y) * 0.35);
          l.fillStyle = 'rgba(20,12,8,.35)'; l.fillRect(Math.round(x) - 1, Math.round(y), 3, 2);
          l.fillStyle = '#26211f'; l.fillRect(Math.round(x) - 1, Math.round(y - up) - 1, 3, 3); l.fillStyle = '#ffcf6b'; l.fillRect(Math.round(x), Math.round(y - up), 1, 1);
        } else {
          l.fillStyle = guided ? '#e9e4d6' : '#ffdf8a'; l.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
          if (guided && (s.tr += dt) > 0.025) { s.tr = 0; this.puff(1, x, y, { v: 3, life: 0.6, s: 2, grow: 2, c: SMOKE }); }
        }
        if (f < 1) return true;
        if (s.w === 'flak') { this.puff(3, s.tx, s.ty, { v: 12, life: 0.45, s: 2, grow: 2, r: 12, c: ['#4a4442', '#5a5450', '#6a645f'] }); this.puff(2, s.tx, s.ty, { v: 20, life: 0.12, s: 2, r: 12, c: FIRE }); }
        else if (quick) this.puff(2, s.tx, s.ty, { v: 26, life: 0.2, s: 1, r: 6, c: SPARK });
        else { if (s.w === 'bomb') { this.boom(s.tx, s.ty, 3.4); this.scorch(s.tx, s.ty, 22); this.shake = Math.max(this.shake, this.visible(s.tx, s.ty) ? 5 : 0); return false; }
          if (s.w === 'rain') { this.boom(s.tx, s.ty, 1.6); this.scorch(s.tx, s.ty, 9); return false; }
          this.boom(s.tx, s.ty, s.w === 'arty' ? 1.9 : s.w === 'missile' ? 1.5 : 0.8); if (s.w === 'arty') this.scorch(s.tx, s.ty, 10); }
        return false;
      });
    }
    drawMini(c) {
      const g = c.getContext('2d'), sx = c.width / this.map.pw, sy = c.height / this.map.ph;
      g.imageSmoothingEnabled = false; g.drawImage(this.mini, 0, 0, c.width, c.height);
      this.depots.forEach(d => { if (d.amt > 0) { g.fillStyle = '#17120f'; g.fillRect(d.x * 16 * sx - 1, d.y * 16 * sy - 1, 11, 8); g.fillStyle = '#ffd35c'; g.fillRect(d.x * 16 * sx, d.y * 16 * sy, 9, 6); } });
      this.blds.forEach(b => { const d = IB.BUILDINGS[b.type]; g.fillStyle = '#17120f'; g.fillRect(b.tx * 16 * sx - 1, b.ty * 16 * sy - 1, d.w * 16 * sx + 2, d.h * 16 * sy + 2); g.fillStyle = IB.NATIONS[this.nation[b.owner]].c[b.owner === this.me ? 0 : 1]; g.fillRect(b.tx * 16 * sx, b.ty * 16 * sy, d.w * 16 * sx, d.h * 16 * sy); });
      g.drawImage(this.fog, 0, 0, c.width, c.height);
      this.units.forEach(u => { g.fillStyle = IB.NATIONS[this.nation[u.owner]].c[u.owner === this.me ? 0 : 1]; const s = IB.UNITS[u.type].vehicle ? 4 : 3; g.fillRect(Math.round(u.x * sx) - 1, Math.round(u.y * sy) - 1, s, s); });
      ((this.state && this.state.c) || []).forEach(([x, y]) => { g.fillStyle = '#17120f'; g.fillRect(x * sx - 4, y * sy - 4, 8, 8); g.fillStyle = '#fff3b8'; g.fillRect(x * sx - 2.5, y * sy - 2.5, 5, 5); });
      const now = performance.now(); this.alerts = this.alerts.filter(a => now - a.at < 6000);
      this.alerts.forEach(a => { const r = 5 + ((now - a.at) / 700 % 1) * 14; g.strokeStyle = '#ff4a30'; g.lineWidth = 3; g.strokeRect(a.x * sx - r, a.y * sy - r, r * 2, r * 2); });
      this.zones.forEach(z => { if (z.nuke) { g.strokeStyle = '#ff4a30'; g.lineWidth = 2; g.beginPath(); g.arc(z.x * sx, z.y * sy, z.r * sx, 0, 7); g.stroke(); } });
      this.pings.forEach(p => { const r = 4 + (p.t % 1) * 16; g.strokeStyle = p.c; g.lineWidth = 3; g.strokeRect(p.x * sx - r, p.y * sy - r, r * 2, r * 2); });
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect((this.cam.x - this.vw / 2) * sx, (this.cam.y - this.vh / 2) * sy, this.vw * sx, this.vh * sy);
    }
  }
  const FIRE = ['#fff6cf', '#ffd35c', '#ff9a2e', '#d9481c', '#7a2b1c'], SPARK = ['#fff3b8', '#ffc04a', '#e06a22'], SMOKE = ['#6a625c', '#554e4a', '#453f3c'], DUST = ['#d9b98a', '#c7a474'];
  IB.View = View;
})();
