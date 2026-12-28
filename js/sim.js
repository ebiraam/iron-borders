// Iron Borders - the battle simulation. Runs only on the host.
// No drawing or networking in here: commands go in, snapshots, states and events come out.
(function () {
  'use strict';
  const IB = window.IB, TS = IB.TILE, DT = IB.TICK_MS / 1000, TAU = Math.PI * 2;

  const wrap = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const turnTo = (a, b, m) => { const d = wrap(b - a); return Math.abs(d) <= m ? b : wrap(a + Math.sign(d) * m); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Distance from a point to a rectangle given in tiles
  const rectDist = (x, y, tx, ty, w, h) => Math.hypot(Math.max(tx * TS - x, 0, x - (tx + w) * TS), Math.max(ty * TS - y, 0, y - (ty + h) * TS));

  // ---- pathfinding: one flow field per destination, shared by the whole group ----
  class Nav {
    constructor(map) {
      this.map = map;
      const N = map.W * map.H;
      this.solid = new Uint8Array(N); // buildings and supply depots
      this.wall = new Uint8Array(N); // walls can be planned through, at a very high price, and are then shot down
      this.block = new Uint8Array(N); this.cost = new Uint8Array(N);
      this.cache = new Map();
      this.rebuild();
    }
    fill(x, y, w, h, v) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.solid[j * this.map.W + i] = v; }
    rebuild() {
      const { W, H, t } = this.map;
      for (let i = 0; i < t.length; i++) this.block[i] = IB.BLOCKED[t[i]] || this.solid[i] ? 1 : 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let near = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.blocked(x + dx, y + dy)) near = 1;
        this.cost[y * W + x] = (t[y * W + x] === IB.T.FORD ? 7 : 0) + (near ? 8 : 0);
      }
      this.cache.clear();
    }
    cell(x, y) { return Math.floor(y / TS) * this.map.W + Math.floor(x / TS); }
    blocked(cx, cy) {
      const { W, H } = this.map;
      return cx < 0 || cy < 0 || cx >= W || cy >= H || this.block[cy * W + cx] === 1;
    }
    free(x, y, r) {
      const a = Math.floor((x - r) / TS), b = Math.floor((x + r) / TS);
      const c = Math.floor((y - r) / TS), d = Math.floor((y + r) / TS);
      return !this.blocked(a, c) && !this.blocked(b, c) && !this.blocked(a, d) && !this.blocked(b, d);
    }
    clear(x0, y0, x1, y1) {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6);
      for (let i = 1; i <= n; i++) if (!this.free(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 5)) return false;
      return true;
    }
    openCell(x, y) { // nearest walkable cell to a world position
      const { W, H } = this.map;
      const cx = clamp(Math.floor(x / TS), 0, W - 1), cy = clamp(Math.floor(y / TS), 0, H - 1);
      for (let r = 0; r < W; r++) {
        let best = -1, bd = 1e9;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || this.blocked(cx + dx, cy + dy)) continue;
          const d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = (cy + dy) * W + cx + dx; }
        }
        if (best >= 0) return best;
      }
      return -1;
    }
    field(goal) { return this.cache.get(goal) || this.flood(goal, [goal]); }
    around(tx, ty, w, h) { // field that leads to the edge of a rectangle
      const key = 'r' + tx + ',' + ty;
      if (this.cache.has(key)) return this.cache.get(key);
      const goals = [];
      for (let y = ty - 1; y <= ty + h; y++) for (let x = tx - 1; x <= tx + w; x++) {
        const side = x < tx || x >= tx + w, cap = y < ty || y >= ty + h;
        if (side !== cap && x >= 0 && y >= 0 && x < this.map.W && y < this.map.H && (!this.blocked(x, y) || this.wall[y * this.map.W + x])) goals.push(y * this.map.W + x);
      }
      return this.flood(key, goals);
    }
    flood(id, goals) {
      const { W, H } = this.map, N = W * H;
      const dist = new Int32Array(N).fill(1e9), next = new Int32Array(N).fill(-1);
      const heap = [], key = [];
      const swap = (i, j) => { let t = heap[i]; heap[i] = heap[j]; heap[j] = t; t = key[i]; key[i] = key[j]; key[j] = t; };
      goals.sort((a, b) => this.wall[a] - this.wall[b]); // cheapest first, as the heap needs
      for (const g of goals) { const k = this.wall[g] ? 3000 : 0; dist[g] = k; next[g] = g; heap.push(g); key.push(k); }
      while (heap.length) {
        const c = heap[0], k = key[0], lc = heap.pop(), lk = key.pop();
        if (heap.length) {
          heap[0] = lc; key[0] = lk;
          for (let i = 0; ;) {
            let m = i; const l = 2 * i + 1, r = l + 1;
            if (l < heap.length && key[l] < key[m]) m = l;
            if (r < heap.length && key[r] < key[m]) m = r;
            if (m === i) break;
            swap(i, m); i = m;
          }
        }
        if (k > dist[c]) continue;
        const x = c % W, y = (c / W) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const thick = this.blocked(x + dx, y + dy);
          if (thick && !(x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H && this.wall[c + dy * W + dx])) continue;
          if (dx && dy && (this.blocked(x + dx, y) || this.blocked(x, y + dy))) continue;
          const n = c + dy * W + dx, nd = k + (dx && dy ? 14 : 10) + this.cost[n] + (thick ? 3000 : 0);
          if (nd >= dist[n]) continue;
          dist[n] = nd; next[n] = c;
          heap.push(n); key.push(nd);
          for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (key[p] <= key[i]) break; swap(i, p); i = p; }
        }
      }
      const f = { dist, next };
      this.cache.set(id, f);
      if (this.cache.size > 220) this.cache.delete(this.cache.keys().next().value);
      return f;
    }
  }

  class Sim {
    // players: [{ id, team, start }]; opts.sandbox adds passive targets
    constructor(map, players, opts) {
      this.map = map; this.players = players; this.opts = opts || {};
      this.nav = new Nav(map);
      this.units = []; this.blds = []; this.byId = new Map();
      this.depots = map.depots.map((d, i) => Object.assign({ i }, d));
      this.shots = []; this.reveal = []; this.events = []; this.notes = [];
      this.tick = 0; this.nextId = 1; this.over = null; this.targetTimer = 0;
      this.domes = []; this.scans = []; this.strikes = []; this.nukes = []; this.crates = []; this.nat = {};
      this.team = {}; this.bank = {}; this.sight = {}; this.known = {}; this.spotted = {}; // enemy buildings each team has seen
      players.forEach(p => {
        this.team[p.id] = p.team; this.nat[p.id] = p.nation; p.alive = true;
        this.bank[p.id] = { money: (this.opts.money || IB.START_MONEY) + (p.bonus || 0), pinged: -99, made: 0, used: 0, up: [0, 0, 0], res: null, s: { made: 0, lost: 0, kills: 0, razed: 0, earned: 0 },
          cd: { scan: IB.POWERS.scan.first * 20, barrage: IB.POWERS.barrage.first * 20 } };
        this.sight[p.team] = new Uint8Array(map.W * map.H); this.known[p.team] = new Uint8Array(map.W * map.H);
      });
      this.depots.forEach(d => this.nav.fill(d.x, d.y, d.w, d.h, 1));
      players.forEach(p => { const s = map.starts[p.start]; this.raise(0, p.id, s.hq.x, s.hq.y, true); });
      const NE = IB.NEUTRAL; this.team[NE] = 98; this.bank[NE] = { money: 0, made: 0, used: 0 };
      (map.derricks || []).forEach(d => this.raise(IB.BTYPE.derrick, NE, d.x, d.y, true));
      if (this.opts.sandbox) { this.team[5] = 99; this.bank[5] = { money: 0, made: 0, used: 0 }; this.sight[99] = new Uint8Array(map.W * map.H); this.known[99] = new Uint8Array(map.W * map.H); }
      this.nav.rebuild();
      players.forEach(p => this.spawnArmy(p));
      this.units.forEach(u => this.eject(u));
      if (this.opts.sandbox) this.spawnTargets();
      this.look(); this.power();
    }

    newId() {
      do { this.nextId = this.nextId % 65000 + 1; } while (this.byId.has(this.nextId));
      return this.nextId;
    }
    spawn(type, owner, x, y, dir) {
      const d = IB.UNITS[type];
      const u = { id: this.newId(), type, d, owner, x, y, dir, tdir: dir, hp: d.hp, cd: 0, vel: 0, moving: false,
        order: { k: 'idle' }, queue: [], tgt: null, prov: 0, hx: x, hy: y, wp: null, px: x, py: y, stuck: 0, dodge: 0, load: 0, wait: 0,
        fly: !!d.air, ammo: d.ammo || 0, pad: null, xp: 0, rank: 0, breach: 0, busy: false, still: 0, morphing: 0, hot: 0, spotters: null };
      this.units.push(u); this.byId.set(u.id, u);
      return u;
    }
    raise(type, owner, tx, ty, done) {
      const d = IB.BUILDINGS[type];
      const b = { id: this.newId(), b: true, type, d, owner, tx, ty, x: (tx + d.w / 2) * TS, y: (ty + d.h / 2) * TS, hp: done ? d.hp : d.hp * 0.1,
        prog: done ? 1 : 0, done: !!done, queue: [], time: 0, rally: null, repair: false, tdir: 0, cd: 0, tgt: null, charge: 0, energy: d.energy || 0, down: 0, hacked: -99 };
      this.blds.push(b); this.byId.set(b.id, b);
      this.nav.fill(tx, ty, d.w, d.h, 1);
      if (d.wall) this.nav.wall[ty * this.map.W + tx] = 1;
      return b;
    }
    spawnArmy(p) {
      const s = this.map.starts[p.start], side = s.x < this.map.W / 2 ? 1 : -1, hq = this.blds.find(b => b.owner === p.id);
      let n = 0;
      IB.START_ARMY.forEach(k => {
        const truck = k === 'truck', x = hq.x + side * (truck ? 10 : 56), y = hq.y + (truck ? side * -44 : (n++ - 1.5) * 16);
        const u = this.spawn(IB.TYPE[k], p.id, x, y, side > 0 ? 0 : Math.PI);
        if (truck) this.begin(u, { k: 'harvest' });
      });
    }
    spawnTargets() {
      [['main', 56, 27], ['light', 58, 31], ['light', 56, 35], ['scout', 61, 29], ['rifle', 60, 33], ['rifle', 61, 34], ['rocket', 62, 32], ['heli', 60, 38]].forEach(([k, x, y]) => {
        const c = this.nav.openCell(x * TS, y * TS);
        this.spawn(IB.TYPE[k], 5, (c % this.map.W + 0.5) * TS, (((c / this.map.W) | 0) + 0.5) * TS, Math.PI);
      });
      if (!this.blds.some(b => b.owner === 5)) { [['barracks', 66, 30], ['power', 66, 34], ['turret', 62, 36]].forEach(([k, x, y]) => this.raise(IB.BTYPE[k], 5, x, y, true)); this.nav.rebuild(); }
      this.units.forEach(u => this.eject(u));
    }

    enemies(a, b) { return this.team[a] !== this.team[b] && a !== IB.NEUTRAL && b !== IB.NEUTRAL; }
    armor(e) { return e.d.jet && !e.fly ? 'light' : e.d.armor; } // parked jets can be hit by anything
    can(u, e) { return !!u.d.weapon && IB.DAMAGE[u.d.weapon][this.armor(e)] > 0 && !(u.d.airOnly && !e.fly); }
    has(pid, key) { return this.blds.some(b => b.owner === pid && b.done && b.hp > 0 && b.d.key === key); }
    count(pid) { let n = 0; for (const u of this.units) if (u.owner === pid) n++; return n; }
    tell(pid, text) { this.notes.push([pid, text]); }
    price(type, pid) { return IB.price(type, this.nat[pid]); }
    up(pid, i) { const k = this.bank[pid]; return !!(k && k.up && k.up[i]); }
    count1(pid, stat, n) { const k = this.bank[pid]; if (k && k.s) k.s[stat] += n; }
    earn(pid, n) { this.bank[pid].money += n; this.count1(pid, 'earned', n); }
    jammed(b) { return this.tick - b.hacked < 6; } // a hacker is keeping it switched off
    ready(b) { return b.done && b.hp > 0 && !this.jammed(b) && !this.low(b.owner); }
    low(pid) { const k = this.bank[pid]; return k.made < k.used; }
    dist(u, e) { return e.b ? rectDist(u.x, u.y, e.tx, e.ty, e.d.w, e.d.h) : Math.hypot(e.x - u.x, e.y - u.y); }
    aim(u, e) { // where on the target to shoot
      if (!e.b) return e;
      return { x: clamp(u.x, e.tx * TS + 7, (e.tx + e.d.w) * TS - 7), y: clamp(u.y, e.ty * TS + 7, (e.ty + e.d.h) * TS - 7) };
    }

    // ---- vision ----
    look() {
      const { W, H } = this.map;
      for (const t in this.sight) this.sight[t].fill(0);
      const see = (e, r) => {
        const s = this.sight[this.team[e.owner]], k = this.known[this.team[e.owner]], q = r / TS, cx = e.x / TS - 0.5, cy = e.y / TS - 0.5;
        for (let y = Math.max(0, Math.ceil(cy - q)); y <= Math.min(H - 1, cy + q); y++) {
          const w = Math.sqrt(q * q - (y - cy) * (y - cy));
          for (let x = Math.max(0, Math.ceil(cx - w)); x <= Math.min(W - 1, cx + w); x++) { s[y * W + x] = 1; k[y * W + x] = 1; }
        }
      };
      for (const u of this.units) see(u, u.d.sight);
      for (const b of this.blds) if (b.owner !== IB.NEUTRAL) see(b, b.done ? b.d.sight : Math.min(60, b.d.sight));
      this.scans = this.scans.filter(q => q.until > this.tick);
      for (const q of this.scans) see({ x: q.x, y: q.y, owner: q.owner }, IB.POWERS.scan.radius);
      // Stealth aircraft show up near detectors, under a drone scan, and just after an attack
      for (const u of this.units) if (u.d.stealth) {
        u.spotters = new Set();
        for (const e of this.units) if (e.d.detect && this.dist(e, u) < e.d.detect) u.spotters.add(this.team[e.owner]);
        for (const e of this.blds) if (e.d.detect && this.ready(e) && Math.hypot(e.x - u.x, e.y - u.y) < e.d.detect) u.spotters.add(this.team[e.owner]);
        for (const q of this.scans) if (Math.hypot(q.x - u.x, q.y - u.y) < IB.POWERS.scan.radius) u.spotters.add(this.team[q.owner]);
      }
      this.reveal = this.reveal.filter(r => r.until > this.tick);
      for (const { team, b } of this.reveal) if (this.sight[team]) for (let y = b.ty; y < b.ty + b.d.h; y++) this.sight[team].fill(1, y * W + b.tx, y * W + b.tx + b.d.w);
      for (const p of this.players) { const s = (this.spotted[p.team] = this.spotted[p.team] || new Set()); for (const b of this.blds) if (!s.has(b.id) && this.sees(p.team, b)) s.add(b.id); }
    }
    // team null means a spectator, who sees everything
    knows(team, b) { return this.team[b.owner] === team || (this.spotted[team] || new Set()).has(b.id); }
    seesAt(team, x, y) { if (team === null) return true; const { W, H } = this.map; return this.sight[team][clamp(Math.floor(y / TS), 0, H - 1) * W + clamp(Math.floor(x / TS), 0, W - 1)] === 1; }
    sees(team, e) {
      if (team === null || this.team[e.owner] === team) return true;
      if (e.d.stealth && e.fly && e.hot < this.tick && !(e.spotters && e.spotters.has(team))) return false;
      if (!e.b) return this.seesAt(team, e.x, e.y);
      const s = this.sight[team], W = this.map.W;
      for (let y = e.ty; y < e.ty + e.d.h; y++) for (let x = e.tx; x < e.tx + e.d.w; x++) if (s[y * W + x]) return true;
      return false;
    }

    // ---- commands from players (never trust the sender) ----
    command(pid, m) {
      const me = this.players.find(p => p.id === pid);
      if (!m || this.over || !me || !me.alive) return;
      const bank = this.bank[pid];
      if (m.k === 'give') {
        const to = this.players.find(p => p.id === m.to);
        if (!to || to === me || !to.alive || to.team !== me.team || !Number.isInteger(m.n) || m.n < 1) return;
        if (bank.money < m.n) { this.tell(pid, 'Not enough supplies'); return; }
        bank.money -= m.n; this.bank[to.id].money += m.n;
        this.event(['g', pid, to.id, m.n]); this.events[this.events.length - 1].team = me.team;
        return;
      }
      if (m.k === 'ping') {
        if (!Number.isFinite(m.x) || !Number.isFinite(m.y) || this.tick - bank.pinged < 15) return;
        bank.pinged = this.tick;
        this.event(['p', pid, Math.round(clamp(m.x, 0, this.map.pw)), Math.round(clamp(m.y, 0, this.map.ph))]); this.events[this.events.length - 1].team = me.team;
        return;
      }
      if (m.k === 'power') { this.usePower(pid, m); return; }
      if (m.k === 'research' || m.k === 'unresearch') {
        const d = Number.isInteger(m.r) && IB.UPGRADES[m.r];
        if (!d) return;
        if (m.k === 'unresearch') { if (bank.res && bank.res.r === m.r) { bank.money += d.cost; bank.res = null; } return; }
        if (bank.up[m.r]) return;
        if (!this.has(pid, 'lab')) { this.tell(pid, 'You need a tech lab first'); return; }
        if (bank.res) { this.tell(pid, 'The lab is already working on an upgrade'); return; }
        if (bank.money < d.cost) { this.tell(pid, 'Not enough supplies'); return; }
        bank.money -= d.cost; bank.res = { r: m.r, t: 0 };
        return;
      }
      if (m.k === 'build') { if (m.b === IB.BTYPE.wall) this.buildWall(pid, m); else this.build(pid, m.b, m.x, m.y); return; }
      if (m.k === 'train' || m.k === 'cancel') {
        const d = Number.isInteger(m.u) && IB.UNITS[m.u], cost = d && this.price(m.u, pid);
        if (!d || (m.k === 'train' && d.nation !== undefined && d.nation !== this.nat[pid])) return;
        const from = this.blds.filter(b => b.owner === pid && b.done && b.hp > 0 && b.d.key === d.from);
        if (m.k === 'cancel') {
          const b = from.filter(q => q.queue.includes(m.u)).sort((p, q) => q.queue.length - p.queue.length)[0];
          if (!b) return;
          const i = b.queue.lastIndexOf(m.u);
          b.queue.splice(i, 1); if (i === 0) b.time = 0;
          bank.money += cost;
          return;
        }
        const b = from.sort((p, q) => p.queue.length - q.queue.length)[0];
        if (!b) return;
        if ((d.needs || []).some(k => !this.has(pid, k))) { this.tell(pid, 'You need other buildings first'); return; }
        if (d.jet && this.units.filter(u => u.owner === pid && u.d.jet).length + from.reduce((n, q) => n + q.queue.filter(t => IB.UNITS[t].jet).length, 0) >= from.length * IB.PADS) { this.tell(pid, 'All landing pads are taken. Build another airfield.'); return; }
        if (d.max && this.units.filter(u => u.owner === pid && u.type === m.u).length + from.reduce((n, q) => n + q.queue.filter(t => t === m.u).length, 0) >= d.max) { this.tell(pid, 'You can have at most ' + d.max + ' of these'); return; }
        if (b.queue.length >= 9) { this.tell(pid, 'That queue is full'); return; }
        if (bank.money < cost) { this.tell(pid, 'Not enough supplies'); return; }
        bank.money -= cost; b.queue.push(m.u);
        return;
      }
      if (m.k === 'sell' || m.k === 'repair' || m.k === 'rally') {
        const b = this.byId.get(m.id);
        if (!b || !b.b || b.owner !== pid || b.hp <= 0) return;
        if (m.k === 'repair') { if (b.done) b.repair = !b.repair; } else if (m.k === 'rally') {
          if (Number.isFinite(m.x) && Number.isFinite(m.y)) { const c = this.nav.openCell(m.x, m.y); b.rally = { x: (c % this.map.W + 0.5) * TS, y: (((c / this.map.W) | 0) + 0.5) * TS }; }
        } else if (!b.d.derrick) { bank.money += Math.round(b.d.cost * (b.done ? 0.5 : 0.8) * (b.done ? b.hp / b.d.hp : 1)); this.refund(b); b.sold = true; b.hp = 0; }
        return;
      }

      if (!Array.isArray(m.ids)) return;
      const us = [], seen = new Set();
      for (const id of m.ids.slice(0, 500)) {
        const u = this.byId.get(id);
        if (u && !u.b && u.owner === pid && !seen.has(id)) { seen.add(id); us.push(u); }
      }
      if (!us.length) return;
      if (m.k === 'stop') { us.forEach(u => { u.queue = []; this.idle(u); }); return; }
      if (m.k === 'harvest') {
        const dep = Number.isInteger(m.dep) && this.depots[m.dep] ? m.dep : undefined;
        us.forEach(u => { if (u.d.truck) this.give(u, { k: 'harvest', dep, back: dep === undefined && u.load > 0 }, m.q); });
        return;
      }
      if (m.k === 'attack') {
        const t = this.byId.get(m.tid);
        if ((!t || (t.b && t.owner === IB.NEUTRAL)) && Number.isFinite(m.x) && Number.isFinite(m.y) && !this.seesAt(me.team, m.x, m.y)) { this.march(us, m.x, m.y, 'amove', m.q); return; }
        if (!t || !this.enemies(pid, t.owner) || (t.b ? !this.knows(me.team, t) : !this.sees(me.team, t))) return;
        const able = us.filter(u => this.can(u, t));
        able.forEach(u => this.give(u, t.b ? { k: 'attack', tid: t.id, x: t.x, y: t.y } : { k: 'attack', tid: t.id }, m.q));
        if (!able.length && us.some(u => u.d.weapon)) this.tell(pid, t.fly ? 'These units cannot shoot at aircraft' : 'These units cannot attack that');
        return;
      }
      if (m.k === 'morph') { us.forEach(u => { if (u.d.morph && !u.morphing) { this.idle(u); u.queue = []; u.morphing = this.tick + 24; } }); return; }
      if (m.k === 'hack') {
        const b = this.byId.get(m.id);
        if (!b || !b.b || b.d.wall || !this.enemies(pid, b.owner) || !this.knows(me.team, b)) return;
        us.forEach(u => { if (u.d.hacker) this.give(u, { k: 'hack', id: b.id }, m.q); });
        return;
      }
      if (m.k === 'enter') { // engineers capture or repair a building
        const b = this.byId.get(m.id);
        if (!b || !b.b || !this.knows(me.team, b)) return;
        if (b.d.wall) { this.tell(pid, 'Engineers cannot use walls'); return; }
        if (this.enemies(pid, b.owner) && b.d.key === 'hq') { this.tell(pid, 'A headquarters cannot be captured'); return; }
        us.forEach(u => { if (u.d.engineer) this.give(u, { k: 'enter', id: b.id }, m.q); });
        return;
      }
      if (m.k !== 'move' && m.k !== 'amove') return;
      if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
      this.march(us, m.x, m.y, m.k, m.q);
    }
    march(us, x, y, k, q) {
      const flying = us.filter(u => u.d.air), n = Math.ceil(Math.sqrt(flying.length));
      flying.forEach((u, i) => this.give(u, { k, x: clamp(x + (i % n - (n - 1) / 2) * 28, 10, this.map.pw - 10), y: clamp(y + (((i / n) | 0) - (n - 1) / 2) * 28, 10, this.map.ph - 10) }, q));
      us = us.filter(u => !u.d.air);
      if (!us.length) return;
      const goal = this.nav.openCell(x, y), f = this.nav.field(goal), W = this.map.W;
      if (this.nav.cell(x, y) !== goal || !this.nav.free(x, y, 5)) { x = (goal % W + 0.5) * TS; y = (((goal / W) | 0) + 0.5) * TS; }
      const slots = this.slots(x, y, f, us);
      us.forEach((u, i) => this.give(u, { k: u.d.weapon ? k : 'move', x: slots[i].x, y: slots[i].y, g: goal }, q));
    }
    slots(gx, gy, f, us) {
      const n = us.length, gap = us.some(u => u.d.vehicle) ? 28 : 12, pts = [];
      if (n === 1) return [{ x: gx, y: gy }];
      for (let r = Math.ceil(Math.sqrt(n) / 2); pts.length < n && r < 40; r += 2) {
        pts.length = 0;
        for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
          const x = gx + i * gap, y = gy + j * gap;
          if (!this.nav.free(x, y, 6)) continue;
          if (f.dist[this.nav.cell(x, y)] < 60 + Math.hypot(i, j) * gap * 1.6) pts.push({ x, y, d: i * i + j * j });
        }
      }
      pts.sort((a, b) => a.d - b.d);
      const use = pts.slice(0, n), out = new Array(n);
      while (use.length < n) use.push({ x: gx, y: gy });
      // Keep the group's shape: each unit takes the free slot closest to its relative position.
      let ax = 0, ay = 0;
      us.forEach(u => { ax += u.x / n; ay += u.y / n; });
      us.map((u, i) => i).sort((a, b) => us[b].d.mass - us[a].d.mass).forEach(i => {
        let bi = 0, bd = 1e12;
        use.forEach((p, k) => { const d = Math.hypot(p.x - gx - (us[i].x - ax), p.y - gy - (us[i].y - ay)); if (d < bd) { bd = d; bi = k; } });
        out[i] = use.splice(bi, 1)[0];
      });
      return out;
    }
    give(u, o, queued) {
      if (queued && u.order.k !== 'idle' && u.order.k !== 'harvest') { if (u.queue.length < 16) u.queue.push(o); return; }
      if (!queued) u.queue = [];
      this.begin(u, o);
    }
    begin(u, o) { u.order = o; u.tgt = null; u.wp = null; u.stuck = 0; u.wait = 0; u.back = false; u.breach = 0; u.still = 0; u.px = u.x; u.py = u.y; }
    lost(u, o) { // the target is gone. If that happened out of sight, carry on to where it was
      if (o.x === undefined || this.seesAt(this.team[u.owner], o.x, o.y)) { this.done(u); return; }
      this.begin(u, { k: 'amove', x: o.x, y: o.y, g: this.nav.openCell(o.x, o.y) });
    }
    idle(u) { this.begin(u, { k: 'idle' }); u.hx = u.x; u.hy = u.y; }
    done(u) { if (u.queue.length) this.begin(u, u.queue.shift()); else this.idle(u); }

    // ---- buildings ----
    build(pid, type, tx, ty) {
      const d = Number.isInteger(type) && IB.BUILDINGS[type], team = this.team[pid], bank = this.bank[pid];
      if (!d || d.derrick || d.wall || (d.nation !== undefined && d.nation !== this.nat[pid])) return;
      if (d.silo && this.opts.super === false) return;
      if (d.silo && this.blds.some(b => b.owner === pid && b.d.silo)) { this.tell(pid, 'You can have only one missile silo'); return; }
      if ((d.needs || []).some(k => !this.has(pid, k))) { this.tell(pid, 'You need other buildings first'); return; }
      if (d.key === 'hq' && this.blds.some(b => b.owner === pid && b.d.key === 'hq')) return;
      if (bank.money < d.cost) { this.tell(pid, 'Not enough supplies'); return; }
      // Explain only with what this team knows. A hidden building still blocks, but is not described.
      const check = blds => IB.placeProblem({ map: this.map, depots: this.depots, blds, me: pid, seen: (x, y) => this.known[team][y * this.map.W + x] === 1 }, type, tx, ty);
      const why = check(this.blds.filter(b => this.knows(team, b))) || (check(this.blds) && 'Something is in the way');
      if (why) { this.tell(pid, why); return; }
      const inside = this.units.filter(u => !u.d.air && rectDist(u.x, u.y, tx, ty, d.w, d.h) < 6);
      if (inside.some(u => this.team[u.owner] !== team)) { this.tell(pid, 'Something is in the way'); return; }
      bank.money -= d.cost;
      this.raise(type, pid, tx, ty, false);
      this.nav.rebuild();
      inside.forEach(u => this.eject(u));
    }
    buildWall(pid, m) {
      const type = IB.BTYPE.wall, d = IB.BUILDINGS[type], team = this.team[pid], bank = this.bank[pid];
      if (d.needs.some(k => !this.has(pid, k))) { this.tell(pid, 'You need other buildings first'); return; }
      let n = this.blds.filter(b => b.owner === pid && b.d.wall).length, built = 0, why = '';
      const pushed = [];
      for (const [x, y] of IB.wallLine(m.x, m.y, m.x2 === undefined ? m.x : m.x2, m.y2 === undefined ? m.y : m.y2)) {
        if (n >= IB.MAX_WALLS) { why = 'You have reached the limit of ' + IB.MAX_WALLS + ' wall pieces'; break; }
        if (bank.money < d.cost) { why = 'Not enough supplies'; break; }
        const check = blds => IB.placeProblem({ map: this.map, depots: this.depots, blds, me: pid, seen: (i, j) => this.known[team][j * this.map.W + i] === 1 }, type, x, y);
        const bad = check(this.blds.filter(b => this.knows(team, b))) || (check(this.blds) && 'Something is in the way');
        if (bad) { why = why || bad; continue; }
        const inside = this.units.filter(u => !u.d.air && rectDist(u.x, u.y, x, y, 1, 1) < 6);
        if (inside.some(u => this.team[u.owner] !== team)) { why = why || 'Something is in the way'; continue; }
        bank.money -= d.cost; n++; built++;
        this.raise(type, pid, x, y, false); pushed.push(...inside);
      }
      if (built) { this.nav.rebuild(); pushed.forEach(u => this.eject(u)); } else if (why) this.tell(pid, why);
    }
    eject(u) { // slide a unit out of a newly occupied tile
      if (u.d.air) return;
      if (this.nav.free(u.x, u.y, 5)) return;
      const c = this.nav.openCell(u.x, u.y);
      u.x = (c % this.map.W + 0.5) * TS; u.y = (((c / this.map.W) | 0) + 0.5) * TS; u.wp = null;
      if (u.order.k === 'idle') { u.hx = u.x; u.hy = u.y; }
    }
    refund(b) { b.queue.forEach(t => { this.bank[b.owner].money += this.price(t, b.owner); }); b.queue = []; }
    power() {
      for (const p in this.bank) this.bank[p].made = this.bank[p].used = 0;
      for (const b of this.blds) if (b.done && !this.jammed(b)) { const k = this.bank[b.owner]; if (b.d.power > 0) k.made += b.d.power; else k.used -= b.d.power; }
    }
    work(b) {
      const d = b.d, bank = this.bank[b.owner];
      if (b.hp <= 0 || b.owner === 5 || b.owner === IB.NEUTRAL) return;
      if (!b.done) {
        const dt = DT * (this.opts.fast || 1);
        b.prog = Math.min(1, b.prog + dt / d.time);
        b.hp = Math.min(d.hp, b.hp + d.hp * 0.9 * dt / d.time);
        if (b.prog < 1) return;
        b.done = true;
        if (!d.wall) this.tell(b.owner, '#built');
        if (d.silo) { // no secret: everyone is told, and shown where it is
          this.event(['m', b.owner, 0]);
          new Set(this.players.map(p => p.team)).forEach(team => this.reveal.push({ team, b, until: this.tick + 40 }));
        }
        if (d.key === 'supply') this.release(b, IB.TYPE.truck); // comes with a free truck
        return;
      }
      if (this.jammed(b)) { b.tgt = null; return; }
      if (d.derrick) this.earn(b.owner, IB.OIL * DT);
      if (d.silo && b.charge < d.charge && !this.low(b.owner)) { b.charge = Math.min(d.charge, b.charge + DT * (this.opts.fast || 1)); if (b.charge >= d.charge) this.event(['m', b.owner, 1]); }
      if (d.dome && this.tick >= b.down) { if (b.energy <= 0) b.energy = d.energy * 0.4; b.energy = Math.min(d.energy, b.energy + 14 * DT); }
      if (b.repair) {
        const cost = d.cost * 0.3 * 0.025 * DT;
        if (b.hp >= d.hp) b.repair = false;
        else if (this.calm(b) && bank.money >= cost) { bank.money -= cost; b.hp = Math.min(d.hp, b.hp + d.hp * 0.025 * DT); }
      }
      if (b.queue.length) {
        const u = IB.UNITS[b.queue[0]];
        b.time = Math.min(u.time, b.time + DT * (this.opts.fast || 1) * (this.low(b.owner) ? 0.5 : 1));
        if (b.time >= u.time && this.count(b.owner) + (IB.pair(b.queue[0], this.nat[b.owner]) ? 2 : 1) <= IB.MAX_UNITS) { const t = b.queue.shift(); b.time = 0; for (let i = IB.pair(t, this.nat[b.owner]) ? 2 : 1; i > 0; i--) { this.release(b, t); this.count1(b.owner, 'made', 1); } this.tell(b.owner, '#unit'); }
      }
      if (d.weapon) {
        b.cd -= DT;
        if (this.low(b.owner)) { b.tgt = null; return; }
        if (b.tgt && (b.tgt.hp <= 0 || !this.can(b, b.tgt) || this.dist(b, b.tgt) > d.range)) b.tgt = null;
        if ((this.tick + b.id) % 5 === 0) b.tgt = this.acquire(b, d.range, false);
        if (b.tgt) {
          const a = Math.atan2(b.tgt.y - b.y, b.tgt.x - b.x);
          b.tdir = turnTo(b.tdir, a, d.tturn * DT);
          if (b.cd <= 0 && Math.abs(wrap(a - b.tdir)) < 0.14) this.fire(b, b.tgt, this.dist(b, b.tgt));
        }
      }
    }
    release(b, type) { // a finished unit leaves the building
      if (IB.UNITS[type].air) {
        const u = this.spawn(type, b.owner, b.x, b.y, -Math.PI / 2);
        if (u.d.jet) { u.fly = false; const p = this.pad(u); if (p) { u.x = p.x; u.y = p.y; } else u.fly = true; this.idle(u); }
        else if (b.rally) this.march([u], b.rally.x + (Math.random() - 0.5) * 24, b.rally.y + (Math.random() - 0.5) * 24, 'amove');
        else this.march([u], b.x + (Math.random() - 0.5) * 60, b.y + 50, 'amove');
        return;
      }
      const c = this.nav.openCell(b.x, (b.ty + b.d.h) * TS + 6), W = this.map.W;
      const u = this.spawn(type, b.owner, (c % W + 0.5) * TS + Math.random() - 0.5, (((c / W) | 0) + 0.5) * TS, Math.PI / 2);
      if (b.rally) this.march([u], b.rally.x + (Math.random() - 0.5) * 24, b.rally.y + (Math.random() - 0.5) * 24, 'amove');
      else if (u.d.truck) this.begin(u, { k: 'harvest' });
      else this.march([u], u.x + (Math.random() - 0.5) * 50, u.y + 22 + Math.random() * 14, 'amove');
    }

    // ---- one simulation step ----
    step() {
      this.tick++;
      if (this.tick % 4 === 0) this.look();
      this.power(); this.research(); this.domes = this.blds.filter(b => b.d.dome && b.energy > 0 && this.ready(b));
      for (const b of this.blds) this.work(b);
      for (const u of this.units) this.think(u);
      this.separate();
      for (const u of this.units) this.checkStuck(u);
      this.flyShots(); this.fromAbove(); if (this.opts.crates) this.runCrates();
      if (this.units.some(u => u.hp <= 0) || this.blds.some(b => b.hp <= 0)) this.bury();
      if (!this.over && this.tick % 10 === 0) this.checkWin();
    }

    research() {
      for (const p of this.players) {
        const k = this.bank[p.id], q = k.res;
        if (!q || !p.alive || this.low(p.id) || !this.blds.some(b => b.owner === p.id && b.d.key === 'lab' && this.ready(b))) continue;
        q.t += DT * (this.opts.fast || 1);
        if (q.t >= IB.UPGRADES[q.r].time) { k.up[q.r] = 1; k.res = null; this.tell(p.id, IB.UPGRADES[q.r].name + ' is ready'); this.tell(p.id, '#tech'); }
      }
    }
    silo(pid) { return this.blds.filter(b => b.owner === pid && b.d.silo && b.done).sort((a, b) => b.charge - a.charge)[0]; }
    usePower(pid, m) {
      const P = typeof m.p === 'string' && Object.prototype.hasOwnProperty.call(IB.POWERS, m.p) && IB.POWERS[m.p], bank = this.bank[pid], team = this.team[pid];
      if (!P || !Number.isFinite(m.x) || !Number.isFinite(m.y) || (P.nation !== undefined && P.nation !== this.nat[pid])) return;
      const x = clamp(m.x, 0, this.map.pw - 1), y = clamp(m.y, 0, this.map.ph - 1);
      if (m.p !== 'scan' && !this.known[team][this.nav.cell(x, y)]) { this.tell(pid, 'Explore that place first'); return; }
      if (m.p === 'nuke') {
        const b = this.silo(pid);
        if (!b || b.charge < b.d.charge || !this.ready(b)) { this.tell(pid, 'The missile is not ready'); return; }
        b.charge = 0; this.nukes.push({ at: this.tick + 160, x, y, owner: pid });
        this.event(['n', pid, Math.round(x), Math.round(y), 8000]);
        return;
      }
      if (!this.has(pid, P.needs)) { this.tell(pid, 'You need a ' + IB.BUILDINGS[IB.BTYPE[P.needs]].name.toLowerCase() + ' first'); return; }
      if (this.tick < bank.cd[m.p]) { this.tell(pid, P.name + ' is not ready'); return; }
      bank.cd[m.p] = this.tick + P.wait * 20;
      if (m.p === 'scan') { this.scans.push({ owner: pid, x, y, until: this.tick + 240 }); return; }
      this.event(['q', 0, pid, Math.round(x), Math.round(y), P.radius, 2600], x, y);
      for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * P.radius; this.strikes.push({ at: this.tick + 34 + i * 5, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, owner: pid }); }
    }
    fromAbove() { // rocket barrages and big missiles
      const from = s => ({ owner: s.owner, b: true, hp: 0, x: s.x, y: s.y - 9999 });
      this.strikes = this.strikes.filter(s => {
        if (s.at > this.tick) return true;
        this.shots.push({ t: 0.9, d: { weapon: 'arty', dmg: 62, splash: 26 }, from: from(s), tgt: null, x: s.x, y: s.y });
        this.event(['f', 'rain', s.owner, Math.round(clamp(s.x - 70, 0, 2000)), Math.round(Math.max(0, s.y - 230)), Math.round(s.x), Math.round(s.y), 900, 0], s.x, s.y);
        return false;
      });
      this.nukes = this.nukes.filter(s => {
        if (s.at > this.tick) return true;
        const R = IB.POWERS.nuke.radius, f = from(s); // spares nobody
        for (const e of this.units.concat(this.blds)) {
          const q = e.b ? this.dist(s, e) : Math.hypot(e.x - s.x, e.y - s.y);
          if (q < R && e.owner !== IB.NEUTRAL) this.hurt(e, 1500 * IB.DAMAGE.nuke[this.armor(e)] * (1 - 0.7 * q / R), f);
        }
        this.event(['k', Math.round(s.x), Math.round(s.y), s.owner]);
        return false;
      });
    }
    runCrates() { // supply crates parachuted onto the map from time to time
      const W = this.map.W, H = this.map.H;
      if (this.tick % 700 === 0 && this.crates.length < this.players.length + 1) for (let i = 0; i < 40; i++) {
        const cx = 3 + Math.floor(Math.random() * (W - 6)), cy = 3 + Math.floor(Math.random() * (H - 6)), x = (cx + 0.5) * TS, y = (cy + 0.5) * TS;
        if (this.nav.blocked(cx, cy) || !this.nav.free(x, y, 12) || this.blds.some(b => Math.hypot(b.x - x, b.y - y) < 190)) continue;
        this.crates.push({ x, y }); break;
      }
      if (this.tick % 3) return;
      this.crates = this.crates.filter(c => {
        if (this.nav.blocked(Math.floor(c.x / TS), Math.floor(c.y / TS))) return false; // something was built on it
        const u = this.units.find(q => !q.fly && q.hp > 0 && q.owner < 5 && Math.hypot(q.x - c.x, q.y - c.y) < q.d.r + 8);
        if (!u) return true;
        const r = Math.random(), hurt = this.units.filter(q => this.team[q.owner] === this.team[u.owner] && Math.hypot(q.x - u.x, q.y - u.y) < 110 && q.hp > 0 && q.hp < q.d.hp);
        if (r < 0.25 && u.d.weapon && u.rank < 3) { u.rank++; u.xp = Math.max(u.xp, u.d.cost * IB.RANKS[u.rank - 1]); this.tell(u.owner, 'Crate: your ' + u.d.name.toLowerCase() + ' was promoted'); }
        else if (r < 0.5 && hurt.length) { hurt.forEach(q => { q.hp = q.d.hp; }); this.tell(u.owner, 'Crate: units nearby were repaired'); }
        else { this.earn(u.owner, 750); this.tell(u.owner, 'Crate: 750 supplies'); }
        this.tell(u.owner, '#crate');
        return false;
      });
    }

    acquire(u, reach, far) { // far: also pick harmless buildings outside weapon range
      let best = null, bs = 1e12;
      const min = u.d.minRange || 0, team = this.team[u.owner];
      const look = e => {
        if (e.hp <= 0 || this.team[e.owner] === team || e.owner === IB.NEUTRAL || e.d.wall || !this.can(u, e)) return;
        const quiet = e.b && !e.d.weapon, d = this.dist(u, e);
        if (d > (quiet && !far ? u.d.range : reach) || d < min || !this.sees(team, e)) return;
        // Prefer targets this weapon is good against, and leave harmless buildings for last
        const s = d / Math.sqrt(IB.DAMAGE[u.d.weapon][this.armor(e)]) - (e === u.tgt ? 12 : 0) + (quiet ? 5000 : 0);
        if (s < bs) { bs = s; best = e; }
      };
      this.units.forEach(look); this.blds.forEach(look);
      return best;
    }

    think(u) {
      const d = u.d, o = u.order;
      u.cd -= DT; u.moving = false; u.busy = false;
      if (u.owner === 5) return; // sandbox targets just stand there
      if (u.morphing) { u.vel = 0; if (this.tick >= u.morphing) this.morph(u); return; }
      if (this.nat[u.owner] === 3 && d.vehicle && u.hp > 0 && this.calm(u)) u.hp = Math.min(d.hp, u.hp + d.hp * 0.012 * DT); // Eisenwald crews
      if (u.rank === 3 && u.hp > 0) u.hp = Math.min(d.hp, u.hp + d.hp * 0.012 * DT); // the best crews repair as they go
      if (d.jet) { this.jet(u); return; }
      if (o.k === 'enter') { this.enter(u, o); if (!u.moving) u.vel = 0; return; }
      if (d.engineer && o.k === 'idle') this.patch(u);
      if (o.k === 'hack') { this.hack(u, o); if (!u.moving) u.vel = 0; return; }
      if (d.hacker && o.k === 'idle' && !u.back && (u.still += DT) > 3) { this.earn(u.owner, IB.HACK * DT); u.busy = true; }
      if (o.k === 'harvest') { this.haul(u, o); if (!u.moving) u.vel = 0; u.tdir = u.dir; return; }
      if (u.tgt && (u.tgt.hp <= 0 || !this.can(u, u.tgt))) u.tgt = null;
      if (o.k === 'attack') {
        const t = this.byId.get(o.tid);
        if (!t || t.hp <= 0 || !this.can(u, t) || !this.enemies(u.owner, t.owner) || (!t.b && !this.sees(this.team[u.owner], t))) { this.lost(u, o); return; }
        u.tgt = t;
      } else if (d.weapon && (this.tick + u.id) % 5 === 0) {
        if (o.k === 'move') u.tgt = d.vehicle ? this.acquire(u, d.range, false) : null;
        else {
          const t = this.acquire(u, d.sight, o.k === 'amove');
          if (t || this.tick > u.prov) u.tgt = t;
        }
      }
      // A wall across the only way in is shot down first, unless there is something better to shoot at
      let wall = u.breach ? this.byId.get(u.breach) : null;
      if (wall && (wall.hp <= 0 || !this.enemies(u.owner, wall.owner))) wall = null;
      if (!wall) u.breach = 0;
      if (wall && u.tgt && this.dist(u, u.tgt) <= d.range && this.dist(u, u.tgt) >= (d.minRange || 0)) wall = null;
      const t = wall || u.tgt, dist = t ? this.dist(u, t) : 0, p = t && this.aim(u, t);
      const inRange = t && dist <= d.range && dist >= (d.minRange || 0);

      if (o.k === 'move' && !wall) {
        if (this.goTo(u, o)) this.done(u);
      } else if (t && dist < (d.minRange || 0)) { // too close to fire: back off
        const a = Math.atan2(u.y - t.y, u.x - t.x), c = this.nav.openCell(u.x + Math.cos(a) * 48, u.y + Math.sin(a) * 48);
        if (this.go(u, (c % this.map.W + 0.5) * TS, (((c / this.map.W) | 0) + 0.5) * TS, this.nav.field(c)) && !wall) { if (o.k === 'attack') this.done(u); else u.tgt = null; }
      } else if (t) {
        // Close in a little past maximum range so units do not flicker at the edge
        if (dist > d.range * (u.vel > 0 ? 0.92 : 1)) {
          const leash = o.k === 'idle' && Math.hypot(u.x - u.hx, u.y - u.hy) > 110;
          if (leash) { u.tgt = null; u.prov = 0; } else this.chase(u, t);
        }
      } else if (o.k === 'amove') {
        if (this.goTo(u, o)) this.done(u);
      } else if (o.k === 'idle' && (u.back || Math.hypot(u.x - u.hx, u.y - u.hy) > 40)) {
        u.back = !this.go(u, u.hx, u.hy, d.air ? null : this.nav.field(this.nav.openCell(u.hx, u.hy)));
        if (!u.back) { u.hx = u.x; u.hy = u.y; }
      }
      if (!u.moving) u.vel = 0;

      // aim and fire
      if (d.vehicle) {
        const want = t && dist < d.range * 1.25 ? Math.atan2(p.y - u.y, p.x - u.x) : u.dir;
        if (d.air || d.fixed) { if (t && !u.moving) u.dir = turnTo(u.dir, want, d.turn * DT); u.tdir = u.dir; } // guns are fixed to the nose
        else u.tdir = turnTo(u.tdir, want, d.tturn * DT);
      } else if (inRange && !u.moving) u.dir = u.tdir = Math.atan2(p.y - u.y, p.x - u.x);
      if (inRange && u.cd <= 0 && (d.vehicle || !u.moving) &&
          Math.abs(wrap(Math.atan2(p.y - u.y, p.x - u.x) - u.tdir)) < 0.14) this.fire(u, t, dist);
    }

    hack(u, o) {
      const b = this.byId.get(o.id);
      if (!b || b.hp <= 0 || !b.done || !this.enemies(u.owner, b.owner)) { this.done(u); return; }
      if (this.dist(u, b) > 105) { this.chase(u, b); return; }
      if (!this.jammed(b)) this.tell(b.owner, 'A hacker has switched off your ' + b.d.name.toLowerCase());
      b.hacked = this.tick; u.busy = true; u.dir = u.tdir = Math.atan2(b.y - u.y, b.x - u.x);
    }
    morph(u) { // walking to flying and back
      const type = IB.TYPE[u.d.morph], d = IB.UNITS[type], part = u.hp / u.d.hp;
      u.morphing = 0;
      if (!d.air) {
        const c = this.nav.openCell(u.x, u.y), x = (c % this.map.W + 0.5) * TS, y = (((c / this.map.W) | 0) + 0.5) * TS;
        if (Math.hypot(x - u.x, y - u.y) > 60) { this.tell(u.owner, 'No room to land here'); return; }
        if (!this.nav.free(u.x, u.y, 5)) { u.x = x; u.y = y; }
      }
      u.type = type; u.d = d; u.hp = d.hp * part; u.fly = !!d.air;
      if (u.order.k === 'idle') { this.idle(u); return; }
      // Orders given during the change still count, but on foot they need a place that can be walked to
      if (!d.air) [u.order].concat(u.queue).forEach(o => {
        if (o.k !== 'move' && o.k !== 'amove') return;
        o.g = this.nav.openCell(o.x, o.y);
        if (this.nav.cell(o.x, o.y) !== o.g || !this.nav.free(o.x, o.y, 5)) { o.x = (o.g % this.map.W + 0.5) * TS; o.y = (((o.g / this.map.W) | 0) + 0.5) * TS; }
      });
      u.wp = null; u.tgt = null; u.stuck = 0; u.hx = u.x; u.hy = u.y;
    }
    calm(b) { return !b.shot || this.tick - b.shot > 80; } // no repairs for 4 seconds after a hit

    // ---- engineers ----
    enter(u, o) {
      const b = this.byId.get(o.id), own = b && this.team[b.owner] === this.team[u.owner];
      if (!b || b.hp <= 0 || !b.done || (own ? b.hp >= b.d.hp : b.d.key === 'hq')) { this.done(u); return; }
      if (!this.reach(u, [b.tx, b.ty, b.d.w, b.d.h])) { u.wait = 0; return; }
      u.busy = true; u.dir = u.tdir = Math.atan2(b.y - u.y, b.x - u.x);
      if (own) { if (this.calm(b) && b.fixed !== this.tick) { b.fixed = this.tick; b.hp = Math.min(b.d.hp, b.hp + b.d.hp * 0.05 * DT); } return; }
      if (!u.wait && b.owner !== 5 && b.owner !== IB.NEUTRAL) this.tell(b.owner, 'An enemy engineer is capturing your ' + b.d.name.toLowerCase());
      u.wait += DT; b.cap = this.tick;
      if (u.wait < (b.owner === IB.NEUTRAL ? 4 : 8)) return;
      const old = b.owner;
      this.reveal.push({ team: this.team[old], b, until: this.tick + 12 });
      this.refund(b); b.time = 0; b.owner = u.owner; b.rally = null; b.repair = false; b.tgt = null;
      [...new Set([this.team[old], this.team[u.owner]])].forEach(team => { this.event(['c', b.type, old, u.owner]); this.events[this.events.length - 1].team = team; });
      u.hp = 0; u.spent = true; // the engineer stays inside to run it
    }
    patch(u) { // engineers with nothing to do repair vehicles standing near them
      if ((this.tick + u.id) % 10 === 0) {
        u.fix = null; let bd = 40;
        for (const v of this.units) if (v.d.vehicle && v.hp > 0 && v.hp < v.d.hp && this.team[v.owner] === this.team[u.owner]) { const q = this.dist(u, v); if (q < bd) { bd = q; u.fix = v; } }
      }
      const v = u.fix;
      if (!v || v.hp <= 0 || v.hp >= v.d.hp || this.dist(u, v) > 48) return;
      v.hp = Math.min(v.d.hp, v.hp + 12 * DT); u.busy = true;
    }

    // ---- aircraft ----
    pad(u) { // this jet's landing place, or null when there is no room
      let b = u.pad && this.byId.get(u.pad.id);
      if (!b || b.owner !== u.owner || b.hp <= 0) {
        u.pad = null; b = null;
        const taken = new Set(this.units.filter(v => v !== u && v.d.jet && v.pad).map(v => v.pad.id + '/' + v.pad.i));
        for (const f of this.blds) {
          if (f.owner !== u.owner || !f.done || f.hp <= 0 || f.d.key !== 'airfield') continue;
          for (let i = 0; i < IB.PADS && !b; i++) if (!taken.has(f.id + '/' + i)) { b = f; u.pad = { id: f.id, i }; }
          if (b) break;
        }
        if (!b) return null;
      }
      return { x: b.tx * TS + 14 + u.pad.i * 26, y: b.ty * TS + 33 };
    }
    drift(u, sp) {
      u.vel = sp; u.moving = true; u.tdir = u.dir;
      u.x = clamp(u.x + Math.cos(u.dir) * sp * DT, 8, this.map.pw - 8); u.y = clamp(u.y + Math.sin(u.dir) * sp * DT, 8, this.map.ph - 8);
    }
    hover(u, x, y) { // helicopters fly straight there
      const left = Math.hypot(x - u.x, y - u.y), a = Math.atan2(y - u.y, x - u.x), d = u.d;
      if (left < 6) return true;
      u.dir = turnTo(u.dir, a, d.turn * DT);
      const sp = Math.min(d.speed * (Math.abs(wrap(a - u.dir)) > 0.9 ? 0.25 : 1), 12 + left * 2.5);
      this.drift(u, Math.min(sp, u.vel + d.speed * 1.5 * DT));
      return false;
    }
    jet(u) { // always moving forward in the air: attack run, home to reload, and out again
      const d = u.d, o = u.order, home = this.pad(u), team = this.team[u.owner];
      let t = null;
      if (o.k === 'attack') {
        t = this.byId.get(o.tid);
        if (!t || t.hp <= 0 || !this.can(u, t) || !this.enemies(u.owner, t.owner) || (!t.b && !this.sees(team, t))) { this.lost(u, o); return; }
      }
      if (!u.fly) {
        if (home) {
          u.x = home.x; u.y = home.y; u.dir = u.tdir = -Math.PI / 2; u.vel = 0;
          u.ammo = Math.min(d.ammo, u.ammo + DT * d.ammo / d.rearm); u.hp = Math.min(d.hp, u.hp + d.hp * 0.04 * DT);
          if (o.k === 'idle' || u.ammo < d.ammo) return;
        }
        u.fly = true; u.ammo = Math.floor(u.ammo);
      }
      const armed = u.ammo >= 1;
      if (o.k === 'amove') {
        if (u.tgt && (u.tgt.hp <= 0 || !this.can(u, u.tgt) || (!u.tgt.b && !this.sees(team, u.tgt)))) u.tgt = null;
        if (armed && (this.tick + u.id) % 5 === 0) u.tgt = this.acquire(u, d.sight, true);
        t = u.tgt;
      }
      let x = u.hx, y = u.hy, landing = false;
      if (armed && t) { const p = this.aim(u, t); x = p.x; y = p.y; }
      else if (o.k === 'move' || (o.k === 'amove' && (armed || !home))) { x = o.x; y = o.y; if (Math.hypot(x - u.x, y - u.y) < 24) { this.done(u); return; } }
      else if (home) { landing = true; x = home.x; y = home.y; }
      else if (o.k !== 'idle') { this.idle(u); return; }
      const left = Math.hypot(x - u.x, y - u.y), a = Math.atan2(y - u.y, x - u.x), off = Math.abs(wrap(a - u.dir));
      if (landing && left < 14) { u.fly = false; u.x = home.x; u.y = home.y; u.vel = 0; return; }
      const rim = u.x < 40 || u.y < 40 || u.x > this.map.pw - 40 || u.y > this.map.ph - 40;
      if (left > 100 || off < 1.1 || rim) u.dir = turnTo(u.dir, a, d.turn * (landing ? 1.7 : 1) * DT); // too close to turn: fly on and come around
      this.drift(u, d.speed * (landing ? Math.min(1, 0.4 + left / 200) : 1));
      if (armed && t && u.cd <= 0 && this.dist(u, t) <= d.range && (d.weapon === 'bomb' || Math.abs(wrap(Math.atan2(y - u.y, x - u.x) - u.dir)) < 0.22)) { this.fire(u, t, this.dist(u, t)); u.ammo--; }
    }

    // Supply trucks: drive to a depot, load, drive back, unload, repeat
    haul(u, o) {
      const cell = this.nav.cell(u.x, u.y);
      const nearest = (list, w) => {
        let best = null, bd = 1e9;
        for (const e of list) { const d = this.nav.around(...w(e)).dist[cell]; if (d < bd) { bd = d; best = e; } }
        return best;
      };
      const room = IB.TRUCK_LOAD * (this.up(u.owner, 2) ? 1.25 : 1);
      if (u.load < room && !o.back) {
        const box = e => [e.x, e.y, e.w, e.h];
        let dep = this.depots[o.dep];
        if (!dep || dep.amt <= 0) { dep = nearest(this.depots.filter(e => e.amt > 0), box); o.dep = dep ? dep.i : undefined; }
        if (dep) {
          if (!this.reach(u, box(dep))) { u.wait = 0; return; }
          if ((u.wait += DT) < 2) return;
          u.wait = 0;
          const n = Math.min(room - u.load, dep.amt);
          u.load += n; dep.amt -= n; if (u.load >= room) o.back = true;
          if (dep.amt <= 0) { this.nav.fill(dep.x, dep.y, dep.w, dep.h, 0); this.nav.rebuild(); }
          return;
        }
        if (!u.load) { this.idle(u); return; }
      }
      const box = e => [e.tx, e.ty, e.d.w, e.d.h];
      const home = nearest(this.blds.filter(b => b.owner === u.owner && b.done && b.d.dock && b.hp > 0), box);
      if (!home) return; // wait here until there is somewhere to deliver
      if (!this.reach(u, box(home))) { u.wait = 0; return; }
      if ((u.wait += DT) < 1) return;
      this.earn(u.owner, u.load);
      u.load = 0; u.wait = 0; o.back = false;
    }
    reach(u, r) { return rectDist(u.x, u.y, ...r) < 15 || this.go(u, null, null, this.nav.around(...r)); }

    chase(u, t) {
      if (u.d.air) { this.hover(u, t.x, t.y); return; }
      if (t.b) { this.go(u, null, null, this.nav.around(t.tx, t.ty, t.d.w, t.d.h)); return; }
      if (!u.cg || this.tick - u.cft > 10 || u.cfid !== t.id || this.nav.block[u.cg]) { u.cg = this.nav.openCell(t.x, t.y); u.cft = this.tick; u.cfid = t.id; }
      this.go(u, t.x, t.y, this.nav.field(u.cg));
    }
    goTo(u, o) {
      if (u.d.air) return this.hover(u, o.x, o.y);
      if (this.nav.block[o.g] || !this.nav.free(o.x, o.y, 5)) { // something was built on the destination
        o.g = this.nav.openCell(o.x, o.y); o.x = (o.g % this.map.W + 0.5) * TS; o.y = (((o.g / this.map.W) | 0) + 0.5) * TS;
      }
      return this.go(u, o.x, o.y, this.nav.field(o.g));
    }

    // Move toward a point, or along the field only if x is null. Returns true on arrival.
    go(u, x, y, f) {
      if (u.d.air) return this.hover(u, x, y);
      const d = u.d, W = this.map.W, nav = this.nav, left = x === null ? 1e9 : Math.hypot(x - u.x, y - u.y);
      if (left < (d.vehicle ? 5 : 3)) return true;
      if (!u.wp || (this.tick + u.id) % 4 === 0 || Math.hypot(u.wp.x - u.x, u.wp.y - u.y) < 6) {
        if (x !== null && nav.clear(u.x, u.y, x, y)) u.wp = { x, y };
        else {
          let c = nav.cell(u.x, u.y), wp = null;
          if (f.dist[c] === 0) return true;
          for (let i = 0; i < 9 && f.dist[c] !== 0; i++) {
            c = f.next[c];
            if (c < 0) break;
            if (nav.block[c]) { if (!wp) { this.meetWall(u, c); return !u.breach && x !== null; } break; }
            const p = { x: (c % W + 0.5) * TS, y: (((c / W) | 0) + 0.5) * TS };
            if (wp && !nav.clear(u.x, u.y, p.x, p.y)) break;
            wp = p;
          }
          if (!wp) return x !== null; // no way there
          u.wp = wp;
        }
      }
      let a = Math.atan2(u.wp.y - u.y, u.wp.x - u.x);
      if (u.dodge > 0) { u.dodge -= DT; a += u.dodgeA; }
      let sp = d.speed * (IB.TSPEED[this.map.t[nav.cell(u.x, u.y)]] || 1);
      if (d.vehicle) {
        u.dir = turnTo(u.dir, a, d.turn * DT);
        const off = Math.abs(wrap(a - u.dir));
        sp *= off > 1 ? 0 : 1 - off * 0.7;
        if (left < 16) sp = Math.min(sp, 10 + left * 2.5);
        u.vel = Math.min(sp, u.vel + d.speed * 2 * DT);
      } else { u.dir = u.tdir = a; u.vel = sp; }
      this.shift(u, Math.cos(u.dir) * u.vel * DT, Math.sin(u.dir) * u.vel * DT);
      u.moving = true;
      return false;
    }
    meetWall(u, c) { // the only way leads through a wall: shoot it if it is not ours
      const W = this.map.W, x = c % W, y = (c / W) | 0, b = this.blds.find(q => q.d.wall && q.tx === x && q.ty === y && q.hp > 0);
      u.breach = b && this.enemies(u.owner, b.owner) && this.can(u, b) ? b.id : 0; u.wp = null;
    }
    shift(u, dx, dy) {
      if (u.fly) { u.x = clamp(u.x + dx, 8, this.map.pw - 8); u.y = clamp(u.y + dy, 8, this.map.ph - 8); return; }
      if (this.nav.free(u.x + dx, u.y + dy, 5)) { u.x += dx; u.y += dy; }
      else if (this.nav.free(u.x + dx, u.y, 5)) u.x += dx;
      else if (this.nav.free(u.x, u.y + dy, 5)) u.y += dy;
    }

    separate() {
      const G = 28, grid = new Map();
      for (const u of this.units) {
        if (u.d.jet) continue;
        const k = Math.floor(u.y / G) * 4096 + Math.floor(u.x / G);
        const l = grid.get(k); if (l) l.push(u); else grid.set(k, [u]);
      }
      for (const u of this.units) {
        if (u.d.jet) continue;
        const gx = Math.floor(u.x / G), gy = Math.floor(u.y / G), hu = u.order.k === 'harvest';
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const l = grid.get((gy + j) * 4096 + gx + i);
          if (l) for (const v of l) {
            if (v.id <= u.id || v.fly !== u.fly) continue;
            if (hu && v.order.k === 'harvest' && u.owner === v.owner) continue; // working trucks share the lane
            let dx = v.x - u.x, dy = v.y - u.y, q = Math.hypot(dx, dy);
            const need = u.d.r + v.d.r;
            if (q >= need) continue;
            if (q < 0.01) { dx = (u.id % 2) - 0.5; dy = 0.5; q = 0.7; }
            if (this.crush(u, v, q) || this.crush(v, u, q)) continue;
            const push = Math.min(2.5, (need - q) * 0.45), m = u.d.mass + v.d.mass;
            this.shift(u, -dx / q * push * v.d.mass / m, -dy / q * push * v.d.mass / m);
            this.shift(v, dx / q * push * u.d.mass / m, dy / q * push * u.d.mass / m);
          }
        }
      }
    }

    crush(u, v, q) { // heavy vehicles run over enemy soldiers
      if (u.d.armor !== 'heavy' || v.d.armor !== 'inf' || u.vel < 14 || q > u.d.r || v.hp <= 0 || !this.enemies(u.owner, v.owner)) return false;
      const a = Math.atan2(v.y - u.y, v.x - u.x);
      if (Math.abs(wrap(a - u.dir)) > 1.2) return false;
      this.hurt(v, 200, u);
      return true;
    }
    checkStuck(u) {
      if (u.d.air) return;
      if (!u.moving) { u.stuck = 0; u.px = u.x; u.py = u.y; return; }
      if (++u.stuck < 20) return;
      const gone = Math.hypot(u.x - u.px, u.y - u.py), o = u.order;
      u.stuck = 0; u.px = u.x; u.py = u.y;
      if (gone > u.d.speed * 0.25) return;
      if ((o.k === 'move' || o.k === 'amove') && Math.hypot(o.x - u.x, o.y - u.y) < 70) { this.done(u); return; }
      if (u.back) { u.back = false; u.hx = u.x; u.hy = u.y; }
      u.dodge = 0.5; u.dodgeA = ((this.tick + u.id) % 2 ? 1 : -1) * 1.1;
    }

    // ---- combat ----
    event(e, ...pts) { this.events.push({ e, pts }); }
    fire(u, t, dist) {
      const d = u.d, p = this.aim(u, t);
      if (d.stealth) u.hot = this.tick + 70; // everyone can see it for a moment
      u.cd = d.reload * (0.93 + 0.14 * Math.random());
      const a = u.tdir + (d.twin ? ((u.side = !u.side) ? 0.2 : -0.2) : 0), m = d.weapon === 'bomb' ? 0 : u.b ? 17 : d.vehicle ? d.r + 5 : 5;
      const sx = u.x + Math.cos(a) * m, sy = u.y + Math.sin(a) * m - (u.b ? 7 : 0);
      let tx = p.x, ty = p.y, time = 0;
      if (d.pspeed) {
        time = d.weapon === 'bomb' ? 0.45 : Math.max(0.05, (dist - m) / d.pspeed);
        if (d.weapon === 'arty') { const e = dist * 0.06; tx += (Math.random() - 0.5) * e; ty += (Math.random() - 0.5) * e; }
        this.shots.push({ t: time, d, from: u, tgt: t, x: tx, y: ty });
      } else this.hurt(t, d.dmg * IB.DAMAGE[d.weapon][this.armor(t)], u);
      this.event(['f', d.weapon, u.owner, Math.round(sx), Math.round(sy - (u.fly ? 14 : 0)), Math.round(tx), Math.round(ty - (t.fly ? 14 : 0)), Math.round(time * 1000), t.b ? 0 : t.id], u.x, u.y, tx, ty);
    }
    flyShots() {
      const keep = [];
      for (const s of this.shots) {
        s.t -= DT;
        if (s.t > 0) { keep.push(s); continue; }
        const mult = IB.DAMAGE[s.d.weapon];
        if (s.d.splash) {
          for (const e of this.units.concat(this.blds)) {
            if (!this.enemies(s.from.owner, e.owner)) continue;
            const q = e.b ? this.dist(s, e) : Math.hypot(e.x - s.x, e.y - s.y) - e.d.r;
            if (q < s.d.splash) this.hurt(e, s.d.dmg * mult[this.armor(e)] * (1 - 0.6 * Math.max(0, q) / s.d.splash), s.from);
          }
        } else if (s.tgt && s.tgt.hp > 0 && (s.tgt.b || s.d.weapon === 'rocket' || s.d.weapon === 'missile' || Math.hypot(s.tgt.x - s.x, s.tgt.y - s.y) < s.tgt.d.r + 9)) {
          this.hurt(s.tgt, s.d.dmg * mult[this.armor(s.tgt)], s.from); // fast units can outrun a tank shell
        }
      }
      this.shots = keep;
    }
    hurt(e, n, from) {
      if (e.hp <= 0 || !(n > 0)) return;
      e.shot = this.tick;
      n *= (1 + 0.12 * (from.rank || 0)) * (1 - 0.1 * (e.rank || 0));
      if (!from.b && this.up(from.owner, 0)) n *= 1.15;
      if (!e.b && e.d.vehicle && this.up(e.owner, 1)) n *= 0.85;
      for (const b of this.domes) { // a shield takes it first, unless the attacker is inside as well
        const R = b.d.radius;
        if (n <= 0 || b.energy <= 0 || this.team[b.owner] !== this.team[e.owner] || Math.hypot(e.x - b.x, e.y - b.y) > R || Math.hypot(from.x - b.x, from.y - b.y) < R) continue;
        const q = Math.min(n, b.energy);
        b.energy -= q; n -= q;
        if (b.energy <= 0) b.down = this.tick + 400;
      }
      if (n <= 0) return;
      e.hp -= n;
      if (e.hp <= 0 && this.enemies(from.owner, e.owner)) this.count1(from.owner, e.b ? 'razed' : 'kills', e.d.wall ? 0 : 1);
      if (e.hp <= 0 && !from.b && this.enemies(from.owner, e.owner)) { // experience
        from.xp += e.b ? (e.d.wall ? 0 : e.d.cost * 0.4) : e.d.cost;
        while (from.rank < 3 && from.xp >= from.d.cost * IB.RANKS[from.rank]) from.rank++;
      }
      if (!e.b && e.d.weapon && e.order.k === 'idle' && !e.tgt && from.hp > 0 && !e.d.jet && this.can(e, from)) { e.tgt = from; e.prov = this.tick + 100; }
    }
    bury() {
      this.units = this.units.filter(u => {
        if (u.hp > 0) return true;
        this.byId.delete(u.id); if (!u.spent && !u.out) this.count1(u.owner, 'lost', 1);
        if (!u.spent) this.event(['d', u.type, u.owner, Math.round(u.x), Math.round(u.y), ang(u.dir), u.fly ? 1 : 0], u.x, u.y);
        return false;
      });
      let gone = false;
      this.blds = this.blds.filter(b => {
        if (b.hp > 0) return true;
        if (b.d.derrick) { // never lost: it can be captured again
          this.event(['x', b.type, b.owner, b.tx, b.ty, 0], b.x, b.y);
          this.reveal.push({ team: this.team[b.owner], b, until: this.tick + 12 });
          b.owner = IB.NEUTRAL; b.hp = b.d.hp * 0.5; b.repair = false;
          return true;
        }
        this.byId.delete(b.id); this.refund(b); if (b.d.wall) this.nav.wall[b.ty * this.map.W + b.tx] = 0;
        this.nav.fill(b.tx, b.ty, b.d.w, b.d.h, 0); gone = true;
        this.event(['x', b.type, b.owner, b.tx, b.ty, b.sold ? 1 : 0], b.x, b.y);
        return false;
      });
      if (gone) this.nav.rebuild();
    }
    isAlive(pid) { const p = this.players.find(q => q.id === pid); return !!p && p.alive; }
    // Whose eyes a player looks through: the team's, or everything once the whole team is out
    eye(pid) { const t = this.team[pid]; return this.players.some(p => p.team === t && p.alive) ? t : null; }
    knownFor(pid) { return Array.from(this.known[this.team[pid]]).join('').replace(/(.)\1*/g, (s, c) => c + s.length + ','); }
    // A player left for good. Returns the teammate who takes over, or null.
    // rank(id): 2 connected, 1 may still come back, 0 gone
    handOver(pid, rank) {
      const p = this.players.find(q => q.id === pid);
      if (!p || !p.alive) return null;
      p.alive = false;
      const heir = this.players.filter(q => q.alive && q.team === p.team && rank(q.id)).sort((a, b) => rank(b.id) - rank(a.id))[0];
      if (!heir) { this.removePlayer(pid); this.event(['o', pid]); return null; }
      const left = this.bank[pid];
      this.blds.forEach(b => { if (b.owner === pid && b.queue.length) { this.refund(b); b.time = 0; } }); // at the price that was paid
      if (left.res) { left.money += IB.UPGRADES[left.res.r].cost; left.res = null; }
      this.units.concat(this.blds).forEach(e => { if (e.owner === pid) e.owner = heir.id; });
      this.bank[heir.id].money += this.bank[pid].money; this.bank[pid].money = 0;
      return heir.id;
    }
    removePlayer(pid) { this.units.concat(this.blds).forEach(u => { if (u.owner === pid) { u.hp = 0; u.out = true; } }); }

    checkWin() {
      if (this.opts.sandbox) {
        if (this.units.some(u => u.owner === 5) || this.blds.some(b => b.owner === 5)) this.targetTimer = 0;
        else if (++this.targetTimer > 60) { this.targetTimer = 0; this.spawnTargets(); }
        return;
      }
      for (const p of this.players) {
        if (!p.alive || this.blds.some(b => b.owner === p.id && !b.d.minor)) continue;
        p.alive = false; this.removePlayer(p.id); // no buildings left: defeated
        this.event(['o', p.id]);
      }
      const teams = new Set(this.players.filter(p => p.alive).map(p => p.team));
      if (teams.size <= 1) {
        const stats = this.players.map(p => { const s = this.bank[p.id].s; return [p.id, s.made, s.lost, s.kills, s.razed, Math.round(s.earned)]; });
        this.over = { team: teams.size ? [...teams][0] : -1, stats, sec: Math.round(this.tick / 20) };
        this.event(['w', this.over.team, stats, this.over.sec]);
      }
    }

    // ---- what each team is allowed to know ----
    // Snapshot: 9 byte header, 12 bytes per unit, 10 bytes per building
    snapshot(team) {
      const us = this.units.filter(u => this.sees(team, u)), bs = this.blds.filter(b => this.sees(team, b));
      const b = new ArrayBuffer(9 + us.length * 12 + bs.length * 10), v = new DataView(b);
      v.setUint8(0, 1); v.setUint32(1, this.tick); v.setUint16(5, us.length); v.setUint16(7, bs.length);
      let o = 9;
      for (const u of us) {
        v.setUint16(o, u.id); v.setUint8(o + 2, u.type); v.setUint8(o + 3, u.owner);
        v.setUint16(o + 4, Math.round(u.x * 32)); v.setUint16(o + 6, Math.round(u.y * 32));
        v.setUint8(o + 8, ang(u.dir)); v.setUint8(o + 9, ang(u.tdir));
        v.setUint8(o + 10, Math.max(1, Math.ceil(u.hp / u.d.hp * 255))); v.setUint8(o + 11, (u.moving ? 1 : 0) | (u.load ? 2 : 0) | (u.fly ? 4 : 0) | (u.rank << 3) | (u.busy ? 32 : 0));
        o += 12;
      }
      for (const e of bs) {
        v.setUint16(o, e.id); v.setUint8(o + 2, e.type); v.setUint8(o + 3, e.owner); v.setUint8(o + 4, e.tx); v.setUint8(o + 5, e.ty);
        v.setUint8(o + 6, clamp(Math.ceil(e.hp / e.d.hp * 255), 1, 255)); v.setUint8(o + 7, e.done ? 255 : Math.floor(e.prog * 254)); v.setUint8(o + 8, e.d.dome ? Math.round(this.ready(e) ? Math.max(0, e.energy) / e.d.energy * 255 : 0) : ang(e.tdir));
        v.setUint8(o + 9, (e.repair ? 1 : 0) | (e.owner !== 5 && this.low(e.owner) ? 2 : 0) | (e.queue.length && this.team[e.owner] === team ? 4 : 0) | (e.cap && this.tick - e.cap < 5 ? 8 : 0) | (this.jammed(e) ? 16 : 0));
        o += 10;
      }
      return b;
    }
    // Money, power, queues and supply depots for one player
    state(pid) {
      const k = this.bank[pid], q = {}, r = {}, team = this.eye(pid);
      for (const b of this.blds) if (b.owner === pid) {
        b.queue.forEach((t, i) => { q[t] = q[t] || [0, 0]; q[t][0]++; if (!i) q[t][1] = Math.max(q[t][1], Math.round(b.time / IB.UNITS[t].time * 100)); });
        if (b.rally) r[b.id] = [Math.round(b.rally.x), Math.round(b.rally.y)];
      }
      const x = {}, pw = {}, left = t => Math.max(0, Math.ceil((t - this.tick) / 20));
      for (const n of ['scan', 'barrage']) if (IB.POWERS[n].nation === this.nat[pid]) pw[n] = this.has(pid, IB.POWERS[n].needs) ? left(k.cd[n]) : -1;
      const mine = this.silo(pid), wait = b => Math.ceil((b.d.charge - b.charge) / (this.opts.fast || 1));
      if (mine) pw.nuke = this.ready(mine) ? wait(mine) : -2;
      if (Object.keys(pw).length) x.pw = pw;
      const sw = this.blds.filter(b => b.d.silo && b.done).map(b => [b.owner, wait(b)]); if (sw.length) x.sw = sw;
      if (k.up.some(Boolean)) x.up = k.up;
      if (k.res) x.res = [k.res.r, Math.round(k.res.t / IB.UPGRADES[k.res.r].time * 100)];
      const cr = this.crates.filter(c => this.seesAt(team, c.x, c.y)).map(c => [c.x, c.y]); if (cr.length) x.c = cr;
      const sc = this.scans.filter(q => team === null || this.team[q.owner] === team).map(q => [Math.round(q.x), Math.round(q.y)]); if (sc.length) x.sc = sc;
      return Object.assign(x, { m: Math.floor(k.money), mk: k.made, us: k.used, q, r, spec: team === null ? 1 : 0, d: this.depots.map(d => (this.seesAt(team, (d.x + 1.5) * TS, (d.y + 1) * TS) ? d.amt : -1)) });
    }
    takeEvents() { const e = this.events; this.events = []; return e; }
    takeNotes() { const n = this.notes; this.notes = []; return n; }
    eventsFor(team, list) {
      return list.filter(({ e, pts, team: only }) => {
        if (only !== undefined) return only === team;
        if (!pts.length || ((e[0] === 'd' || e[0] === 'x' || e[0] === 'f' || e[0] === 'q') && this.team[e[2]] === team)) return true;
        for (let i = 0; i < pts.length; i += 2) if (this.seesAt(team, pts[i], pts[i + 1])) return true;
        return false;
      }).map(x => x.e);
    }
  }
  const ang = a => Math.round(a / TAU * 256) & 255;

  IB.readSnapshot = function (b) {
    const v = new DataView(b), n = v.getUint16(5), m = v.getUint16(7), units = new Map(), blds = new Map();
    let o = 9;
    for (let i = 0; i < n; i++, o += 12) {
      const id = v.getUint16(o), fl = v.getUint8(o + 11);
      units.set(id, { id, type: v.getUint8(o + 2), owner: v.getUint8(o + 3), x: v.getUint16(o + 4) / 32, y: v.getUint16(o + 6) / 32,
        dir: v.getUint8(o + 8), tdir: v.getUint8(o + 9), hp: v.getUint8(o + 10) / 255, moving: fl & 1, full: fl & 2, fly: fl & 4, rank: (fl >> 3) & 3, busy: fl & 32 });
    }
    for (let i = 0; i < m; i++, o += 10) {
      const id = v.getUint16(o), p = v.getUint8(o + 7), fl = v.getUint8(o + 9);
      blds.set(id, { id, b: true, type: v.getUint8(o + 2), owner: v.getUint8(o + 3), tx: v.getUint8(o + 4), ty: v.getUint8(o + 5),
        hp: v.getUint8(o + 6) / 255, prog: p / 254, done: p === 255, tdir: v.getUint8(o + 8), repair: fl & 1, low: fl & 2, busy: fl & 4, cap: fl & 8, hacked: fl & 16 });
    }
    return { tick: v.getUint32(1), units, blds };
  };
  IB.Nav = Nav; IB.Sim = Sim;
})();
