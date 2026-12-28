// Iron Borders - shared constants, unit stats and map generation.
// Everything here must give the same result on every player's device.
(function () {
  'use strict';
  const IB = (window.IB = window.IB || {});

  IB.VERSION = 5;          // bump when the network format changes
  IB.TILE = 16;            // world pixels per tile
  IB.TICK_MS = 50;         // simulation step (20 per second)
  IB.SNAP_EVERY = 2;       // send a snapshot every N ticks

  IB.NATIONS = [
    { name: 'Valoria',   c: ['#8fc4ff', '#3f86e0', '#22509a'] },
    { name: 'Drakmar',   c: ['#ff9a86', '#d8432f', '#8c2119'] },
    { name: 'Zhen-Kai',  c: ['#ffe08a', '#e0a526', '#94680f'] },
    { name: 'Eisenwald', c: ['#b9e58c', '#5fa53a', '#366420'] },
    { name: 'Solmara',   c: ['#e2b0ff', '#a25bd6', '#643091'] },
    { name: 'Targets',   c: ['#d6d2c8', '#97938a', '#5d5a54'] }
  ];

  IB.NEUTRAL = 6;          // owner number of oil derricks nobody has captured

  // Damage multiplier: weapon kind -> armor kind. 0 means it cannot be aimed at.
  IB.DAMAGE = {
    bullet: { inf: 1.0,  light: 0.35, heavy: 0.06, bld: 0.2, air: 0.16 },
    rocket: { inf: 0.25, light: 1.0, heavy: 1.1, bld: 1.0, air: 0.9 },
    shell:  { inf: 0.6,  light: 1.2, heavy: 1.0, bld: 0.8, air: 0 },
    arty:   { inf: 1.0,  light: 1.0, heavy: 0.7, bld: 1.5, air: 0 },
    flak:   { inf: 0.8,  light: 0.5, heavy: 0.12, bld: 0.1, air: 1.0 },
    snipe:  { inf: 1.0,  light: 0, heavy: 0, bld: 0, air: 0 },
    bomb:   { inf: 1.0,  light: 1.0, heavy: 0.9, bld: 1.6, air: 0 },
    nuke:   { inf: 1.0,  light: 1.0, heavy: 0.8, bld: 1.0, air: 0.6 },
    missile:{ inf: 0.5,  light: 1.1, heavy: 1.2, bld: 1.1, air: 0.9 }
  };

  // Distances are world pixels, speeds pixels per second, times seconds.
  IB.UNITS = [
    { key: 'rifle', cost: 100, time: 4, from: 'barracks',  name: 'Rifleman',       armor: 'inf',   hp: 60,  speed: 28, r: 4, mass: 1,  sight: 130,
      weapon: 'bullet', dmg: 6,  reload: 0.5, range: 74 },
    { key: 'rocket', cost: 200, time: 6, from: 'barracks', name: 'Rocket soldier', armor: 'inf',   hp: 55,  speed: 25, r: 4, mass: 1,  sight: 135,
      weapon: 'rocket', dmg: 40, reload: 2.4, range: 98,  pspeed: 170 },
    { key: 'scout', cost: 350, time: 7, from: 'factory',  name: 'Scout car',      armor: 'light', hp: 120, speed: 78, r: 9, mass: 5,  sight: 170, detect: 120,
      weapon: 'bullet', dmg: 6,  reload: 0.3, range: 76,  vehicle: true, turn: 4.2, tturn: 6 },
    { key: 'light', cost: 600, time: 10, from: 'factory',  name: 'Light tank',     armor: 'heavy', hp: 220, speed: 54, r: 11, mass: 10, sight: 145,
      weapon: 'shell',  dmg: 32, reload: 1.6, range: 88,  pspeed: 300, vehicle: true, turn: 3.0, tturn: 3.4 },
    { key: 'main', cost: 900, time: 14, from: 'factory',   name: 'Main tank',      armor: 'heavy', hp: 380, speed: 41, r: 13, mass: 16, sight: 145,
      weapon: 'shell',  dmg: 54, reload: 2.0, range: 96,  pspeed: 300, vehicle: true, turn: 2.3, tturn: 2.6 },
    { key: 'arty', cost: 900, time: 15, from: 'factory',   name: 'Artillery',      armor: 'light', hp: 130, speed: 33, r: 12, mass: 12, sight: 205,
      weapon: 'arty',   dmg: 70, reload: 4.5, range: 200, minRange: 56, splash: 24, pspeed: 130,
      vehicle: true, turn: 1.8, tturn: 1.4 },
    { key: 'truck', cost: 600, time: 10, from: 'supply', name: 'Supply truck', armor: 'light', hp: 180, speed: 50, r: 10, mass: 12, sight: 120,
      truck: true, vehicle: true, turn: 3.2, tturn: 3 },
    { key: 'engineer', cost: 300, time: 8, from: 'barracks', name: 'Engineer', armor: 'inf', hp: 50, speed: 27, r: 4, mass: 1, sight: 120, engineer: true },
    { key: 'sniper', cost: 500, time: 10, from: 'barracks', needs: ['lab'], name: 'Sniper', armor: 'inf', hp: 50, speed: 27, r: 4, mass: 1, sight: 185,
      weapon: 'snipe', dmg: 90, reload: 2.6, range: 155 },
    { key: 'flak', cost: 700, time: 10, from: 'factory', name: 'Anti-air truck', armor: 'light', hp: 170, speed: 60, r: 11, mass: 9, sight: 165, detect: 140,
      weapon: 'flak', dmg: 8, reload: 0.25, range: 128, vehicle: true, turn: 3.2, tturn: 5 },
    // Aircraft fly over everything. Jets carry a few missiles and land at an airfield to reload.
    { key: 'heli', cost: 1000, time: 14, from: 'airfield', name: 'Helicopter', armor: 'air', hp: 230, speed: 84, r: 11, mass: 8, sight: 170,
      weapon: 'rocket', dmg: 28, reload: 1.3, range: 104, pspeed: 230, vehicle: true, air: true, turn: 3.6, tturn: 3.6 },
    { key: 'jet', cost: 1400, time: 18, from: 'airfield', needs: ['lab'], name: 'Fighter jet', armor: 'air', hp: 170, speed: 185, r: 12, mass: 8, sight: 170,
      weapon: 'missile', dmg: 130, reload: 0.35, range: 125, pspeed: 300, vehicle: true, air: true, jet: true, ammo: 2, rearm: 7, turn: 3.2, tturn: 3.2 },
    // ---- nation units: only the nation with this number can build them ----
    { key: 'bomber', nation: 0, cost: 1800, time: 22, from: 'airfield', needs: ['lab'], name: 'Stealth bomber', armor: 'air', hp: 210, speed: 150, r: 14, mass: 10, sight: 150,
      weapon: 'bomb', dmg: 270, splash: 38, reload: 1, range: 24, pspeed: 60, vehicle: true, air: true, jet: true, stealth: true, ammo: 1, rearm: 11, turn: 2.8, tturn: 2.8 },
    { key: 'twin', nation: 1, cost: 1500, time: 20, from: 'factory', needs: ['lab'], name: 'Twin tank', armor: 'heavy', hp: 620, speed: 34, r: 15, mass: 24, sight: 150,
      weapon: 'shell', dmg: 58, reload: 1.2, range: 98, pspeed: 300, vehicle: true, turn: 1.9, tturn: 2.2, twin: true },
    { key: 'hacker', nation: 2, cost: 600, time: 12, from: 'barracks', needs: ['lab'], name: 'Hacker', armor: 'inf', hp: 45, speed: 27, r: 4, mass: 1, sight: 140, hacker: true, max: 8 },
    { key: 'destroyer', nation: 3, cost: 1300, time: 17, from: 'factory', needs: ['lab'], name: 'Tank destroyer', armor: 'heavy', hp: 340, speed: 36, r: 13, mass: 15, sight: 178,
      weapon: 'shell', dmg: 118, reload: 2.9, range: 165, pspeed: 420, vehicle: true, fixed: true, turn: 1.7, tturn: 1.7 },
    { key: 'mech', nation: 4, cost: 1600, time: 20, from: 'factory', needs: ['lab'], name: 'Storm mech', armor: 'heavy', hp: 560, speed: 42, r: 13, mass: 16, sight: 155,
      weapon: 'shell', dmg: 54, reload: 1.15, range: 98, pspeed: 300, vehicle: true, turn: 3.4, tturn: 3.4, morph: 'mechair', mech: true },
    { key: 'mechair', nation: 4, cost: 1600, time: 20, from: 'none', name: 'Storm mech (flying)', armor: 'air', hp: 400, speed: 112, r: 13, mass: 10, sight: 170,
      weapon: 'flak', dmg: 11, reload: 0.3, range: 112, vehicle: true, air: true, turn: 3.8, tturn: 3.8, morph: 'mech' }
  ];
  IB.TRUCK_LOAD = 120;
  IB.PADS = 3;             // jets per airfield
  IB.OIL = 8;              // supplies per second from each oil derrick
  IB.MAX_WALLS = 120;      // per player
  IB.HACK = 2;             // supplies per second from a hacker who is left alone
  // Powers are aimed at the map and then need time to recharge (seconds)
  IB.POWERS = {
    scan:    { nation: 0, name: 'Drone scan',     needs: 'hq',  wait: 75,  first: 20, radius: 140 },
    barrage: { nation: 1, name: 'Rocket barrage', needs: 'lab', wait: 140, first: 90, radius: 62 },
    nuke:    { name: 'Launch missile', radius: 104 }
  };
  IB.UPGRADES = [
    { name: 'Better shells', cost: 2000, time: 40, info: 'All your units do 15% more damage.' },
    { name: 'Thick armor', cost: 2000, time: 40, info: 'Your vehicles and aircraft take 15% less damage.' },
    { name: 'Bigger loads', cost: 1500, time: 30, info: 'Your supply trucks carry 25% more.' }
  ];
  IB.NATION_INFO = [
    'Stealth bomber, seen only near anti-air, scout cars and drones. Drone scan shows any place on the map.',
    'Twin tank, slow and very tough. Rocket barrage rains rockets on any explored place.',
    'Hacker earns supplies and switches off enemy buildings. Riflemen and rocket soldiers arrive in pairs, 25% cheaper.',
    'Tank destroyer outranges gun turrets. All vehicles slowly repair themselves out of combat.',
    'Storm mech walks as a tank or flies against aircraft. Shield dome absorbs fire from outside.'
  ];
  IB.pair = (type, nation) => nation === 2 && (type === 0 || type === 1);
  IB.price = (type, nation) => IB.UNITS[type].cost * (IB.pair(type, nation) ? 1.5 : 1);
  IB.INFO = {
    rifle: 'Cheap. Good against soldiers, weak against tanks.', rocket: 'Good against tanks and aircraft. Weak against riflemen.', scout: 'Very fast. Good for exploring, chasing soldiers and finding stealth aircraft.',
    light: 'Fast tank for early attacks.', main: 'The backbone of an army. Drives over soldiers. Cannot shoot at aircraft.', arty: 'Very long range, great against buildings. Helpless up close.', truck: 'Brings supplies from the crates to your base by itself.',
    engineer: 'Captures oil derricks and enemy buildings, repairs buildings, and fixes vehicles next to him.', sniper: 'Kills soldiers from far away. Cannot hurt vehicles.', flak: 'Shoots down aircraft and finds stealth. Weak against tanks.',
    heli: 'Flies over everything. Good against tanks, weak against anti-air and rocket soldiers.', jet: 'Two strong missiles per flight, then it reloads at the airfield.',
    bomber: 'Nearly invisible. Drops one huge bomb per flight. Best against buildings.', twin: 'Twice the firepower and a lot of armor, but slow.', hacker: 'Left alone, earns 120 supplies a minute. Right-click an enemy building to switch it off. At most 8.',
    destroyer: 'Outranges tanks and turrets. The gun is fixed, so keep enemies in front of it.', mech: 'Fights like a tank on foot. Transform (T) to fly and shoot down aircraft.', mechair: 'Fast, and strong against aircraft. Transform (T) to land.',
    hq: 'The heart of your base. Trucks deliver here.', power: 'Gives 100 power. Without enough power, production halves and turrets stop.', supply: 'Trucks deliver here. Comes with a free truck.', barracks: 'Trains soldiers.', factory: 'Builds vehicles.',
    turret: 'Guards the base against ground attacks.', airfield: 'Builds aircraft. Room for 3 jets.', lab: 'Unlocks advanced units and upgrades.', aa: 'Shoots only aircraft, and finds stealth.', wall: 'Slows attackers down. Drag a line.',
    derrick: 'Send an engineer to capture it. Earns 480 supplies a minute.', silo: 'Charges for 5 minutes, then can hit any explored place. Everyone sees the countdown.', dome: 'Absorbs fire from outside for everything of your team near it. Attackers inside can shoot freely.'
  };
  IB.RANKS = [1, 2.5, 5];  // promoted after destroying this many times its own price
  IB.MAX_UNITS = 80;       // per player
  IB.START_MONEY = 5000;

  // Sizes are in tiles. Positive power is produced, negative is used.
  // dock: trucks deliver here. reach: how far from it new buildings can be placed.
  IB.BUILDINGS = [
    { key: 'hq',       name: 'Headquarters',  w: 4, h: 3, cost: 2500, time: 40, power: 30,  hp: 2200, sight: 190, reach: 7, dock: true },
    { key: 'power',    name: 'Power plant',   w: 2, h: 2, cost: 500,  time: 9,  power: 100, hp: 700,  sight: 110, reach: 4, needs: ['hq'] },
    { key: 'supply',   name: 'Supply center', w: 3, h: 3, cost: 1200, time: 14, power: -20, hp: 1000, sight: 120, reach: 4, needs: ['hq'], dock: true },
    { key: 'barracks', name: 'Barracks',      w: 3, h: 2, cost: 500,  time: 9,  power: -20, hp: 900,  sight: 120, reach: 4, needs: ['hq', 'power'] },
    { key: 'factory',  name: 'War factory',   w: 4, h: 3, cost: 1500, time: 18, power: -30, hp: 1300, sight: 120, reach: 4, needs: ['hq', 'power', 'supply'] },
    { key: 'turret',   name: 'Gun turret',    w: 2, h: 2, cost: 600,  time: 9,  power: -25, hp: 650,  sight: 165, reach: 2, needs: ['hq', 'barracks'],
      weapon: 'shell', dmg: 36, reload: 1.3, range: 124, pspeed: 300, tturn: 3.2 },
    { key: 'airfield', name: 'Airfield',      w: 5, h: 3, cost: 1200, time: 16, power: -30, hp: 1100, sight: 130, reach: 4, needs: ['hq', 'power', 'factory'] },
    { key: 'lab',      name: 'Tech lab',      w: 3, h: 3, cost: 2000, time: 20, power: -40, hp: 900,  sight: 120, reach: 4, needs: ['hq', 'power', 'factory'] },
    { key: 'aa',       name: 'Anti-air site', w: 2, h: 2, cost: 700,  time: 9,  power: -20, hp: 600,  sight: 180, reach: 2, needs: ['hq', 'barracks'],
      weapon: 'flak', dmg: 13, reload: 0.28, range: 172, tturn: 5, airOnly: true, detect: 150 },
    // Minor buildings do not keep a player alive and do not extend the base
    { key: 'wall',     name: 'Wall',          w: 1, h: 1, cost: 50,   time: 2,  power: 0,   hp: 550,  sight: 24,  reach: -9, needs: ['hq', 'barracks'], wall: true, minor: true },
    { key: 'derrick',  name: 'Oil derrick',   w: 2, h: 2, cost: 1000, time: 1,  power: 0,   hp: 800,  sight: 110, reach: -9, derrick: true, minor: true },
    { key: 'silo',     name: 'Missile silo',  w: 3, h: 3, cost: 5000, time: 35, power: -80, hp: 1400, sight: 120, reach: 2, needs: ['hq', 'lab'], silo: true, charge: 300 },
    { key: 'dome',     name: 'Shield dome',   w: 2, h: 2, cost: 1500, time: 16, power: -50, hp: 600,  sight: 120, reach: 2, needs: ['hq', 'lab'], nation: 4, dome: true, energy: 700, radius: 92 }
  ];
  // The tiles of a straight wall, at most 24 long, along the longer direction
  IB.wallLine = function (x, y, x2, y2) {
    if (![x, y, x2, y2].every(n => Number.isInteger(n) && Math.abs(n) < 1000)) return [];
    const dx = x2 - x, dy = y2 - y, flat = Math.abs(dx) >= Math.abs(dy), n = Math.min(23, Math.max(Math.abs(dx), Math.abs(dy))), r = [];
    for (let i = 0; i <= n; i++) r.push(flat ? [x + Math.sign(dx) * i, y] : [x, y + Math.sign(dy) * i]);
    return r;
  };
  IB.BTYPE = {};
  IB.BUILDINGS.forEach((b, i) => { b.id = i; b.armor = 'bld'; b.r = Math.min(b.w, b.h) * 8; IB.BTYPE[b.key] = i; });

  // Checks a building spot. Used by the host as the rule and by players for the green/red preview.
  // c: { map, depots, blds, me, seen(x, y) }. Returns the problem, or null when the spot is fine.
  IB.placeProblem = function (c, type, tx, ty) {
    const d = IB.BUILDINGS[type], { W, H, t } = c.map;
    if (!d || !Number.isInteger(tx) || !Number.isInteger(ty) || tx < 1 || ty < 1 || tx + d.w >= W || ty + d.h >= H) return 'Outside the map';
    for (let y = ty; y < ty + d.h; y++) for (let x = tx; x < tx + d.w; x++) {
      if (!c.seen(x, y)) return 'Explore this area first';
      if (t[y * W + x] !== IB.T.SAND && t[y * W + x] !== IB.T.ROAD) return 'The ground here is not flat';
    }
    const gap = (x, y, w, h) => Math.max(x - tx - d.w, tx - x - w, y - ty - d.h, ty - y - h);
    for (const p of c.depots) if (p.amt > 0 && gap(p.x, p.y, p.w, p.h) < 2) return 'Leave room around the supplies';
    let near = false;
    for (const b of c.blds) {
      const e = IB.BUILDINGS[b.type], g = gap(b.tx, b.ty, e.w, e.h);
      if (g < 0) return 'Something is already there';
      if (g < 1 && !d.wall && !e.wall) return 'Leave a gap between buildings';
      if (b.owner === c.me && b.done && g <= e.reach + (d.wall ? 3 : 0)) near = true;
    }
    return near ? null : 'Too far from your base';
  };
  IB.TYPE = {};
  IB.UNITS.forEach((u, i) => { u.id = i; IB.TYPE[u.key] = i; });

  IB.START_ARMY = ['truck', 'rifle', 'rifle', 'rifle', 'rifle'];

  // ---- terrain ----
  const T = (IB.T = { SAND: 0, ROAD: 1, ROCK: 2, WATER: 3, BRIDGE: 4, FORD: 5 });
  IB.BLOCKED = [false, false, true, true, false, false];
  IB.TSPEED = [1, 1.15, 0, 0, 1.15, 0.62];

  // Integer hash and smooth noise: no trigonometry, so identical on all devices.
  function hash(x, y, s) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function noise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  IB.hash = hash; IB.noise = noise;

  // Map 1: Desert Crossing. The right half is the left half rotated by 180 degrees,
  // so both sides are exactly equal.
  function desertCrossing() {
    const W = 96, H = 64, t = new Uint8Array(W * H);
    const starts = [{ x: 11, y: 31, hq: { x: 9, y: 30 } }, { x: W - 1 - 11, y: H - 1 - 31, hq: { x: 83, y: 31 } }];
    const half = [[9, 20, 20000], [20, 50, 14000], [30, 13, 14000]], depots = [];
    half.forEach(([x, y, amt]) => { depots.push({ x, y, w: 3, h: 2, amt }, { x: W - x - 3, y: H - y - 2, w: 3, h: 2, amt }); });
    const oil = [42, 42], derricks = [{ x: oil[0], y: oil[1] }, { x: W - oil[0] - 2, y: H - oil[1] - 2 }];
    const rocks = [[21, 13, 5, 3], [29, 42, 3.5, 5.5], [13, 46, 5.5, 2.6], [35, 21, 2.8, 4],
      [24, 57, 6, 2.2], [8, 11, 3.4, 2.6], [36, 52, 2.4, 2], [27, 28, 1.8, 1.6], [34, 6, 3, 2]];
    const cell = (x, y) => {
      const n = noise(x / 3.1, y / 3.1, 7);
      const edge = Math.min(x, y, H - 1 - y);
      const v = (y - (H - 1) / 2) / ((H - 1) / 2);
      const river = (W - 1) / 2 + v * (1 - Math.abs(v)) * 26;
      const dr = Math.abs(x - river);
      if (y >= 29 && y <= 34 && x >= 42) return T.BRIDGE;
      if (dr < 3.1) {
        if ((y >= 8 && y <= 13) || (y >= 50 && y <= 55)) return T.FORD;
        return T.WATER;
      }
      if (edge < 1 || edge < 2.4 * n) return T.ROCK;
      const sx = x - starts[0].x, sy = y - starts[0].y;
      const open = (x > oil[0] - 3 && x < oil[0] + 4 && y > oil[1] - 3 && y < oil[1] + 4) || half.some(([a, b]) => x > a - 4 && x < a + 6 && y > b - 4 && y < b + 5);
      if (sx * sx + sy * sy > 130 && dr > 5 && !open) {
        for (const [cx, cy, rx, ry] of rocks) {
          const dx = (x - cx) / rx, dy = (y - cy) / ry;
          if (dx * dx + dy * dy < 1 + (n - 0.5) * 0.9) return T.ROCK;
        }
      }
      const roadY = 31.5 + (noise(x / 9, 0, 3) - 0.5) * 7 * Math.min(1, (river - x) / 14);
      if (x > 8 && Math.abs(y - roadY) < 1.4) return T.ROAD;
      return T.SAND;
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W / 2; x++) {
      const v = cell(x, y);
      t[y * W + x] = v;
      t[(H - 1 - y) * W + (W - 1 - x)] = v;
    }
    // Fill any pocket that cannot be reached from the first start position.
    const seen = new Uint8Array(W * H), q = [starts[0].y * W + starts[0].x];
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
    return { id: 'desert', name: 'Desert Crossing', W, H, t, starts, depots, derricks, pw: W * IB.TILE, ph: H * IB.TILE };
  }
  IB.MAPS = { desert: desertCrossing };
})();
