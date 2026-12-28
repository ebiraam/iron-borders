// Iron Borders - menus, controls and the match loop.
(function () {
  'use strict';
  const IB = window.IB, $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  let host = null, client = null, sim = null, view = null, clock = null;
  let players = [], me = 0, armed = false, boxMode = false, pinging = false, groups = {}, raf = 0, ping = 0, ended = false;
  const RULES = () => ({ map: 'desert', money: 5000, super: true, crates: true });
  let rules = RULES(), aiming = null;         // aiming: the power being pointed at the map
  let tokens = {}, holds = {};                // host: secret seat keys, and timers for players who dropped out
  let seat = null, waitUntil = 0, retry = 0;  // guest: my seat, and reconnecting
  const HOLD = 60000;
  const keys = new Set(), mouse = { x: -1, y: -1, inside: false };

  // ---- menus ----
  const show = id => ['menu', 'lobby', 'game'].forEach(s => { $(s).hidden = s !== id; });
  const say = (id, text, bad) => { $(id).textContent = text || ''; $(id).classList.toggle('bad', !!bad); };
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
  const myName = () => { const n = $('name').value.trim().slice(0, 16) || 'Commander'; store.set('ib-name', n); return n; };
  $('name').value = store.get('ib-name') || '';
  // The seat survives a page reload, so a player can come back to a running match
  const saveSeat = s => { seat = s; try { if (s) sessionStorage.setItem('ib-seat', JSON.stringify(s)); else sessionStorage.removeItem('ib-seat'); } catch (e) { /* private mode */ } };
  try { seat = JSON.parse(sessionStorage.getItem('ib-seat')); } catch (e) { seat = null; }
  const byPid = pid => players.find(p => p.id === pid);

  function toMenu(text) {
    if (host) host.close(); if (client) client.close();
    if (clock) clock.terminate();
    cancelAnimationFrame(raf); clearTimeout(retry);
    Object.values(holds).forEach(clearTimeout);
    resetTouch(); ended = false; armed = false; setAim(null); closeChat(); ['options', 'guide', 'tip'].forEach(i => { $(i).hidden = true; }); $('llog').textContent = '';
    host = client = sim = view = clock = null; players = []; tokens = {}; holds = {}; waitUntil = 0;
    show('menu'); say('menuMsg', text, !!text); busy(false);
    $('backBtn').hidden = !(seat && seat.playing);
  }
  // After a match, everyone who is still connected goes back to the lobby together
  function leaveField() {
    if (clock) clock.terminate();
    cancelAnimationFrame(raf); clearTimeout(retry); Object.values(holds).forEach(clearTimeout);
    resetTouch(); setAim(null); closeChat(); $('tip').hidden = $('wait').hidden = true;
    ended = armed = false; waitUntil = 0; holds = {}; sim = view = clock = null;
  }
  $('again').onclick = () => {
    if (!host || !sim || !ended) return;
    leaveField();
    players = players.filter(p => p.id === me || (!p.off && !p.gone));
    players.forEach(p => { p.off = p.gone = p.out = false; });
    Object.keys(tokens).forEach(k => { if (!byPid(+k)) delete tokens[k]; });
    players.forEach(p => host.to(p.id, { t: 'welcome', token: tokens[p.id] }));
    show('lobby'); lobby();
  };
  const busy = b => { ['hostBtn', 'joinBtn', 'soloBtn', 'backBtn'].forEach(i => { $(i).disabled = b; }); };
  const freeOf = (key, from) => { for (let i = from; i < 5; i++) if (!players.some(p => p[key] === i)) return i; return 0; };
  const makePlayer = (id, name) => ({ id, name: name || 'Commander', team: freeOf('team', 0), nation: freeOf('nation', 0), start: 0, bonus: 0 });
  const announce = text => { toast(text); if (host) host.all({ t: 'toast', text }); };

  // Players as everyone should see them, with who is out taken from the simulation
  const roster = () => { if (sim) players.forEach(p => { p.out = !sim.isAlive(p.id); }); return players; };

  // ---- hosting ----
  $('hostBtn').onclick = () => {
    me = 0; players = []; players.push(makePlayer(0, myName())); tokens = {}; rules = RULES(); busy(true); say('menuMsg', 'Opening a room...');
    const mine = host = new IB.Host({
      open: code => { $('code').textContent = code; show('lobby'); lobby(); },
      join: name => {
        if (sim) return { why: 'That match has already started.' };
        if (players.length >= IB.MAPS[rules.map]().starts.length) return { why: 'That room is full.' };
        let pid = 1; while (byPid(pid)) pid++;
        players.push(makePlayer(pid, name));
        tokens[pid] = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
        return { pid };
      },
      rejoin: token => {
        const pid = Object.keys(tokens).map(Number).find(i => tokens[i] === token), p = pid && byPid(pid);
        return sim && p && !p.gone ? pid : null;
      },
      joined: (pid, back) => {
        if (!back) { host.to(pid, { t: 'welcome', token: tokens[pid] }); lobby(); return; }
        clearTimeout(holds[pid]); delete holds[pid];
        const p = byPid(pid), was = p.off; p.off = false;
        host.to(pid, { t: 'start', map: rules.map, players: roster(), rules, you: pid, known: sim.knownFor(pid), over: sim.over, nukes: sim.nukes.map(n => [n.x, n.y, (n.at - sim.tick) * 50]) });
        host.all({ t: 'players', players: roster() });
        if (was) announce(p.name + ' is back');
      },
      leave: (pid, onPurpose) => {
        const p = byPid(pid);
        if (!p) return;
        if (!sim) { players = players.filter(q => q !== p); delete tokens[pid]; lobby(); return; }
        if (p.gone) return;
        p.off = true;
        if (onPurpose) release(pid);
        else {
          clearTimeout(holds[pid]); holds[pid] = setTimeout(() => release(pid), HOLD);
          // Someone already out, or after the end, may also come back: to watch, or to see the result
          if (!sim.over && sim.isAlive(pid)) announce(p.name + ' lost connection and has 60 seconds to return');
        }
        host.all({ t: 'players', players: roster() });
      },
      message: (pid, m) => {
        if (m.t === 'cmd') { if (sim) sim.command(pid, m.c); } else if (m.t === 'set' && !sim) { setPlayer(pid, m); lobby(); }
        else if (m.t === 'chat') relayChat(pid, m.text, !!m.team);
      },
      error: text => { if (host === mine) toMenu(text); }
    });
  };
  // A player is gone for good: the base goes to a teammate, or is removed
  function release(pid) {
    const p = byPid(pid);
    if (!sim || !p || p.gone) return;
    clearTimeout(holds[pid]); delete holds[pid];
    p.gone = p.off = true;
    const heir = sim.over ? null : sim.handOver(pid, i => (byPid(i).gone ? 0 : byPid(i).off ? 1 : 2));
    announce(p.name + ' left the match' + (heir === null ? '' : '. ' + byPid(heir).name + ' now controls their base'));
    host.all({ t: 'players', players: roster() });
  }
  function setPlayer(pid, m) {
    const p = byPid(pid);
    if (!p) return;
    if (Number.isInteger(m.nation) && m.nation >= 0 && m.nation < 5 && !players.some(q => q !== p && q.nation === m.nation)) p.nation = m.nation;
    if (Number.isInteger(m.team) && m.team >= 0 && m.team < 5) p.team = m.team;
  }

  // ---- lobby ----
  const choice = (options, value, disabled, label, change) => {
    const s = el('select'); s.setAttribute('aria-label', label); s.disabled = disabled;
    options.forEach(([v, text, off]) => { const o = el('option', '', text); o.value = v; o.disabled = !!off; s.append(o); });
    s.value = value; s.onchange = () => change(isNaN(s.value) ? s.value : +s.value);
    return s;
  };
  function lobby() {
    if (host) host.links.forEach((l, pid) => host.to(pid, { t: 'lobby', players, rules, you: pid, code: host.code }));
    const map = IB.MAPS[rules.map](), ul = $('plist'); ul.textContent = '';
    for (let i = 0; i < map.starts.length; i++) {
      const p = players[i], li = el('li', p ? '' : 'empty'), dot = el('i');
      if (!p) { li.append(dot, el('span', '', 'Open place')); ul.append(li); continue; }
      const mine = p.id === me, set = m => { if (host) { setPlayer(p.id, m); lobby(); } else client.send(Object.assign({ t: 'set' }, m)); };
      dot.style.background = IB.NATIONS[p.nation].c[1];
      li.append(dot, el('span', 'who', p.name + (mine ? ' (you)' : '')));
      const row = el('div', 'opts');
      row.append(choice(IB.NATIONS.slice(0, 5).map((n, k) => [k, n.name, players.some(q => q !== p && q.nation === k)]), p.nation, !mine, 'Nation of ' + p.name, v => set({ nation: v })),
        choice([0, 1, 2, 3, 4].map(k => [k, 'Team ' + (k + 1)]), p.team, !mine && !host, 'Team of ' + p.name, v => set({ team: v })));
      if (host) row.append(choice([[0, 'No bonus'], [2500, '+2500'], [5000, '+5000'], [10000, '+10000']], p.bonus, false, 'Extra starting supplies for ' + p.name, v => { p.bonus = v; lobby(); }));
      else if (p.bonus) row.append(el('small', '', '+' + p.bonus + ' supplies'));
      if (host && !mine) { const k = el('button', 'kick', 'Remove'); k.onclick = () => host.kick(p.id); row.append(k); }
      li.append(row); ul.append(li);
    }
    const opts = $('rules'); opts.textContent = '';
    opts.append(choice(Object.keys(IB.MAPS).map(id => { const m = IB.MAPS[id](); return [id, m.name + ' (' + m.starts.length + ' players)', m.starts.length < players.length]; }), rules.map, !host, 'Map', v => { rules.map = v; lobby(); }),
      choice([[3000, '3000 supplies'], [5000, '5000 supplies'], [10000, '10000 supplies'], [20000, '20000 supplies']], rules.money, !host, 'Starting supplies', v => { rules.money = v; lobby(); }),
      choice([[1, 'Superweapons on'], [0, 'Superweapons off']], rules.super ? 1 : 0, !host, 'Superweapons', v => { rules.super = !!v; lobby(); }),
      choice([[1, 'Supply crates on'], [0, 'Supply crates off']], rules.crates ? 1 : 0, !host, 'Supply crates', v => { rules.crates = !!v; lobby(); }));
    const own = byPid(me); $('nationInfo').textContent = own ? IB.NATIONS[own.nation].name + ': ' + IB.NATION_INFO[own.nation] : '';
    preview(map);
    $('link').hidden = !(host && IB.relay); $('link').textContent = invite();
    const teams = new Set(players.map(p => p.team)).size;
    $('startBtn').hidden = !host; $('startBtn').disabled = teams < 2;
    say('lobbyMsg', !host ? 'Waiting for the host to start...' : players.length < 2 ? (IB.relay ? 'Send this link to your friends.' : 'Send this code to your friends.') : teams < 2 ? 'Everyone is on the same team. You need at least two teams.' : 'Ready when you are.');
  }
  function preview(map) {
    const c = $('preview'), g = c.getContext('2d'), col = { desert: ['#c99e68', '#a07c53', '#6d5445', '#28607a', '#8d8a84', '#8aa793'], snow: ['#dfe8ee', '#a6a6a6', '#68707b', '#25536f', '#8d8a84', '#a3c8d8'], city: ['#a09a8a', '#5c5b61', '#423c37', '#25536f', '#8d8a84', '#8aa793'] }[map.theme || 'desert'];
    c.width = map.W * 2; c.height = map.H * 2;
    for (let i = 0; i < map.t.length; i++) { g.fillStyle = col[map.t[i]]; g.fillRect(i % map.W * 2, ((i / map.W) | 0) * 2, 2, 2); }
    map.depots.forEach(d => { g.fillStyle = '#17120f'; g.fillRect(d.x * 2 - 1, d.y * 2 - 1, 8, 6); g.fillStyle = '#ffd35c'; g.fillRect(d.x * 2, d.y * 2, 6, 4); });
    (map.derricks || []).forEach(d => { g.fillStyle = '#17120f'; g.fillRect(d.x * 2 - 1, d.y * 2 - 1, 6, 6); g.fillStyle = '#ff8a4a'; g.fillRect(d.x * 2, d.y * 2, 4, 4); });
    map.starts.forEach(s => { g.fillStyle = '#17120f'; g.fillRect(s.x * 2 - 6, s.y * 2 - 6, 13, 13); g.fillStyle = '#fff'; g.fillRect(s.x * 2 - 4, s.y * 2 - 4, 9, 9); });
  }

  // ---- joining ----
  // until: keep trying to get back into a running match until this time
  // orJoin: if the seat is refused, join as a new player
  function connect(code, token, until, orJoin) {
    const mine = client = new IB.Client(code, myName(), token, {
      message: m => {
        if (m.t === 'welcome') saveSeat({ code, token: m.token });
        else if (m.t === 'lobby') { if (view) leaveField(); players = m.players; rules = m.rules; me = m.you; $('code').textContent = m.code; show('lobby'); lobby(); }
        else if (m.t === 'start') {
          const knewOut = view && byPid(me) && byPid(me).out;
          until = 0; waitUntil = 0; orJoin = false; $('wait').hidden = true; players = m.players; rules = m.rules || rules; me = m.you;
          if (seat) saveSeat(Object.assign(seat, { playing: true }));
          if (!view) { begin(m.map); if (m.known) view.recall(m.known); }
          // The match may have moved on while we were away
          view.zones = view.zones.filter(z => !z.nuke).concat((m.nukes || []).map(n => ({ x: n[0], y: n[1], r: IB.POWERS.nuke.radius, t: 0, d: n[2] / 1000, nuke: true })));
          if (m.over) view.onWin(m.over.team, m.over.stats, m.over.sec); else if (byPid(me).out && !knewOut) view.onOut(me);
        } else if (m.t === 'players') { players = m.players; lastTop = ''; }
        else if (m.t === 'ev' && view) view.addEvents(m.k, m.e);
        else if (m.t === 'st' && view) view.setState(m.s);
        else if (m.t === 'toast') toast(String(m.text));
        else if (m.t === 'chat') showChat(m);
      },
      snapshot: b => { if (view) view.snapshot(b); },
      ping: ms => { ping = Math.round(ms); },
      lost: (text, final) => {
        if (client !== mine) return;
        client = null;
        if (ended && view) { toast(text); return; }
        if (final && orJoin) { saveSeat(null); connect(code); return; }
        const limit = until || (view && seat ? performance.now() + HOLD : 0);
        if (!final && limit && performance.now() < limit) {
          waitUntil = limit; if (view) { waitText(); $('wait').hidden = false; }
          retry = setTimeout(() => connect(code, seat.token, limit), 2000);
          return;
        }
        if (final || view) saveSeat(null);
        toMenu(text);
      }
    });
  }
  $('joinBtn').onclick = () => {
    const code = $('joinCode').value.trim().toUpperCase();
    if (!/^[A-Z]{5}$/.test(code)) { say('menuMsg', 'Enter the 5-letter room code.', true); $('joinCode').focus(); return; }
    busy(true); say('menuMsg', 'Connecting...');
    if (seat && seat.code === code) connect(code, seat.token, 0, true); else connect(code);
  };
  $('backBtn').onclick = () => { if (!seat) return; busy(true); say('menuMsg', 'Going back to your match...'); connect(seat.code, seat.token); };
  $('backBtn').hidden = !(seat && seat.playing);
  $('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('joinBtn').click(); });
  $('soloBtn').onclick = () => { me = 0; players = []; players.push(makePlayer(0, myName())); players[0].nation = +$('soloNation').value || 0; store.set('ib-nation', players[0].nation); rules = Object.assign(RULES(), { money: 20000 }); startHost(true); };
  IB.NATIONS.slice(0, 5).forEach((n, i) => { const o = el('option', '', n.name); o.value = i; $('soloNation').append(o); });
  $('soloNation').value = store.get('ib-nation') || 0;
  $('startBtn').onclick = () => { if (!$('startBtn').disabled) startHost(false); };
  $('leaveLobby').onclick = () => { saveSeat(null); toMenu(); };
  // Through a launcher, friends get a link that already contains the room code.
  const invite = () => (IB.relay ? IB.relay.url + '/#' : '') + $('code').textContent;
  const copyLabel = () => (IB.relay ? 'Copy link' : 'Copy code');
  const linkCode = () => { const m = /^#([A-Za-z]{5})$/.exec(location.hash); if (m) $('joinCode').value = m[1].toUpperCase(); };
  linkCode(); window.addEventListener('hashchange', linkCode);
  busy(true); IB.ready.then(() => { busy(false); $('copyBtn').textContent = copyLabel(); });
  $('copyBtn').onclick = async () => {
    try { await navigator.clipboard.writeText(invite()); $('copyBtn').textContent = 'Copied'; }
    catch (e) { $('copyBtn').textContent = 'Copy it by hand'; }
    setTimeout(() => { $('copyBtn').textContent = copyLabel(); }, 1500);
  };

  // ---- running a match ----
  function startHost(sandbox) {
    const map = IB.MAPS[rules.map](), N = map.starts.length;
    // Teammates get neighbouring bases; which team starts where is random
    const order = {}; players.forEach(p => { if (!(p.team in order)) order[p.team] = Math.random(); });
    const line = players.slice().sort((a, b) => order[a.team] - order[b.team] || a.id - b.id);
    if (!sandbox) line.forEach((p, i) => { p.start = Math.floor(i * N / line.length); });
    if (host) players.forEach(p => host.to(p.id, { t: 'start', map: map.id, players, rules, you: p.id }));
    sim = new IB.Sim(map, players.map(p => ({ id: p.id, team: p.team, start: p.start, bonus: p.bonus, nation: p.nation })), { sandbox, money: rules.money, super: rules.super, crates: rules.crates, fast: sandbox ? 2 : 1 });
    begin(map.id);
    // The clock lives in a worker, so the match keeps running if the host switches tabs.
    clock = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),20)'], { type: 'text/javascript' })));
    let last = performance.now();
    clock.onmessage = () => {
      const now = performance.now();
      if (now - last > 1000) last = now - IB.TICK_MS; // computer was asleep: do not fast-forward
      while (now - last >= IB.TICK_MS && sim) {
        last += IB.TICK_MS; sim.step();
        if (sim.tick % IB.SNAP_EVERY) continue;
        // Everyone gets only what their own team can see
        const ev = sim.takeEvents(), shots = new Map();
        for (const p of players) {
          if (p.off) continue;
          const eye = sim.eye(p.id);
          if (!shots.has(eye)) shots.set(eye, [sim.snapshot(eye), sim.eventsFor(eye, ev)]);
          const [b, seen] = shots.get(eye), st = sim.tick % 4 === 0 ? sim.state(p.id) : null;
          if (p.id === me) { view.snapshot(b); if (seen.length) view.addEvents(sim.tick, seen); if (st) view.setState(st); }
          else if (host) { host.binary(p.id, b); if (seen.length) host.to(p.id, { t: 'ev', k: sim.tick, e: seen }); if (st) host.to(p.id, { t: 'st', s: st }); }
        }
        for (const [pid, text] of sim.takeNotes()) { if (pid === me) toast(text); else if (host) host.to(pid, { t: 'toast', text }); }
      }
    };
  }
  const allies = () => players.filter(p => p.id !== me && p.team === byPid(me).team && !p.gone);
  function begin(mapId) {
    const map = IB.MAPS[mapId](), mini = $('mini');
    resetTouch(); ended = false; armed = false; boxMode = false; pinging = false; groups = {}; ping = 0;
    setAim(null); closeChat(); $('chatLog').textContent = ''; $('chatBtn').hidden = !host && !client;
    show('game'); ['result', 'leaveAsk', 'wait', 'gift', 'tip'].forEach(i => { $(i).hidden = true; });
    mini.width = Math.round(192 * map.W / map.H); mini.height = 192; mini.style.aspectRatio = map.W + ' / ' + map.H;
    view = new IB.View($('view'), map, me, players);
    view.setZoom(Math.round((Math.min(view.w, view.h) < 600 ? 2 : 3) * view.dpr));
    const s = map.starts[byPid(me).start];
    view.cam.x = s.x * 16; view.cam.y = s.y * 16; view.clamp();
    view.steady = !opt.shake; view.onSound = (n, v, side) => IB.sound.play(n, v, side);
    view.onWin = (team, stats, sec) => { const won = team === byPid(me).team; finish(won ? 'Victory' : 'Defeat', won ? 'All enemy bases are destroyed.' : 'Your side has lost its last building.', true, stats, sec); };
    view.onNuke = pid => { const p = byPid(pid); toast((pid === me ? 'You' : p ? p.name : 'Someone') + ' launched a missile. Leave the red circle!'); IB.sound.play('siren'); IB.sound.say('Warning. Missile launched.', true); };
    view.onSilo = (pid, ready) => {
      const p = byPid(pid); if (!p) return;
      toast(pid === me ? (ready ? 'Your missile is ready' : 'Your missile silo is charging. Everyone can see it.') : p.name + (ready ? ' has a missile ready' : ' has built a missile silo. It is marked on your map.'));
      IB.sound.play(ready ? 'siren' : 'alarm', 0.8); IB.sound.say(ready ? (pid === me ? 'Missile ready.' : 'Warning. Enemy missile ready.') : 'Warning. Missile silo detected.', pid !== me && p.team !== byPid(me).team);
    };
    view.onPing = pid => { IB.sound.play('ping'); if (pid !== me) toast(byPid(pid).name + ' marked a spot on the map'); };
    view.onCapture = (type, old, now) => { IB.sound.play('capture'); const n = IB.BUILDINGS[type].name.toLowerCase(); toast(now === me ? 'You captured the ' + n : old === me ? byPid(now).name + ' captured your ' + n : byPid(now).team === byPid(me).team ? byPid(now).name + ' captured an enemy ' + n : byPid(now).name + ' captured your team\'s ' + n); };
    view.onGift = (from, to, n) => { if (to === me) toast(byPid(from).name + ' sent you ' + n + ' supplies'); else if (from === me) toast('Sent ' + n + ' supplies to ' + byPid(to).name); };
    view.onOut = pid => {
      const p = byPid(pid);
      if (!p) return;
      p.out = true; lastTop = '';
      if (pid !== me) toast(p.name + ' has been defeated');
      else if (allies().some(a => !a.out)) toast('Your base is gone. Your team is still fighting.');
      else if (new Set(players.filter(q => !q.out && !q.gone).map(q => q.team)).size > 1) finish('Defeat', 'Your last building has been destroyed. You can stay and watch the rest.', false);
    };
    lastSel = null; lastTop = ''; lastAlarm = 0; wasLow = false; hinted = {}; lastPowers = ''; placing(null); makeCards(); $('side').classList.remove('open');
    $('pingBtn').hidden = !allies().length;
    let prev = performance.now(), slow = 0;
    const frame = now => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
      scroll(dt); view.draw(dt);
      if ((slow += dt) > 0.12) { slow = 0; hud(); }
    };
    cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    if (!host && !client) toast('Practice: build a base. Grey targets do not shoot back.');
  }
  function finish(title, text, over, stats, sec) {
    if (ended) return;
    setAim(null); IB.sound.play(title === 'Victory' ? 'win' : 'lose'); IB.sound.say(title + '.', true);
    if (over) { ended = true; saveSeat(null); clearTimeout(retry); waitUntil = 0; $('wait').hidden = true; } // nothing left to reconnect to
    $('resultTitle').textContent = title; $('resultText').textContent = text + (over && client ? ' The host can start another match with everyone here.' : '');
    $('again').hidden = !(over && host); $('resultBack').classList.toggle('main', !(over && host));
    const box = $('stats'); box.textContent = '';
    if (Array.isArray(stats)) {
      const tb = el('table'), head = el('tr'); ['After ' + clockText(sec || 0), 'Trained', 'Lost', 'Destroyed', 'Buildings', 'Supplies'].forEach(h => head.append(el('th', '', h))); tb.append(head);
      stats.forEach(([pid, ...v]) => { const p = byPid(pid), r = el('tr'), n = el('td', '', p ? p.name : 'Player'); if (p) n.style.color = IB.NATIONS[p.nation].c[0]; r.append(n); v.forEach(x => r.append(el('td', '', x))); tb.append(r); });
      box.append(tb);
    }
    $('result').hidden = false;
  }
  $('resultBack').onclick = () => { if (host && !ended) { $('result').hidden = true; $('leaveBtn').click(); } else { saveSeat(null); toMenu(); } };
  $('resultWatch').onclick = () => { $('result').hidden = true; };
  $('leaveBtn').onclick = () => { if (ended) { $('result').hidden = false; return; } $('leaveAsk').hidden = false; $('leaveText').textContent = host ? 'You are the host, so leaving ends the match for everyone.' : client ? (allies().length ? 'A teammate will take over your base.' : 'Your base and army will be removed.') : 'Go back to the menu?'; };
  $('leaveNo').onclick = () => { $('leaveAsk').hidden = true; };
  $('leaveYes').onclick = $('waitLeave').onclick = () => { saveSeat(null); toMenu(); };
  $('fullBtn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); };
  // Closing the page during a match is treated as a lost connection, so a reload can come back
  window.addEventListener('pagehide', () => { if (host) host.all({ t: 'bye' }); if (client && !view) client.close(); });
  let toastT = 0;
  const clockText = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const CUES = { built: 'Construction complete.', unit: 'Unit ready.', tech: 'Upgrade complete.', crate: '' };
  function toast(text) {
    const c = text[0] === '#' ? text.slice(1) : ''; if (c && c in CUES) { IB.sound.play(c); if (CUES[c]) IB.sound.say(CUES[c]); return; } // a sound, not a message
    $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; }, 4000); }

  // ---- chat ----
  const talk = {};
  let teamOnly = false;
  function relayChat(pid, text, team) { // runs on the host
    const p = byPid(pid), now = performance.now(), T = (talk[pid] = (talk[pid] || []).filter(q => now - q < 6000));
    if (!p || typeof text !== 'string' || T.length >= 5) return;
    text = text.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!text) return;
    T.push(now);
    const m = { t: 'chat', from: pid, text, team };
    players.forEach(q => { if (team && q.team !== p.team) return; if (q.id === me) showChat(m); else if (!q.off) host.to(q.id, m); });
  }
  function showChat(m) {
    const p = byPid(m.from), box = view ? $('chatLog') : $('llog'), row = el('p'), n = el('b', '', (p ? p.name : 'Player') + (m.team ? ' (team)' : '') + ': ');
    if (p) n.style.color = IB.NATIONS[p.nation].c[0];
    row.append(n, document.createTextNode(String(m.text).slice(0, 120))); box.append(row);
    while (box.childElementCount > (view ? 5 : 40)) box.firstChild.remove();
    if (view) setTimeout(() => row.remove(), 14000); else box.scrollTop = box.scrollHeight;
    if (m.from !== me) IB.sound.play('chat');
  }
  const sendChat = (text, team) => { if (host) relayChat(me, text, team); else if (client) client.send({ t: 'chat', text, team }); };
  function openChat() { if (!host && !client) return; $('chatForm').hidden = false; $('chatTo').hidden = !allies().length; if (!allies().length) teamOnly = false; $('chatTo').textContent = teamOnly ? 'To team' : 'To all'; $('chatText').focus(); }
  function closeChat() { $('chatForm').hidden = true; $('chatText').value = ''; $('chatText').blur(); }
  $('chatTo').onclick = () => { teamOnly = !teamOnly; $('chatTo').textContent = teamOnly ? 'To team' : 'To all'; $('chatText').focus(); };
  $('chatBtn').onclick = () => { if ($('chatForm').hidden) openChat(); else closeChat(); };
  $('chatForm').onsubmit = e => { e.preventDefault(); sendChat($('chatText').value, teamOnly); closeChat(); };
  $('chatText').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeChat(); });
  $('lform').onsubmit = e => { e.preventDefault(); sendChat($('ltext').value, false); $('ltext').value = ''; };

  // ---- options and help ----
  let opt = { vol: 60, voice: true, shake: true, edge: true };
  try { Object.assign(opt, JSON.parse(store.get('ib-options') || '{}')); } catch (e) { /* keep the defaults */ }
  function useOptions(save) {
    $('vol').value = opt.vol; $('oVoice').checked = opt.voice; $('oShake').checked = opt.shake; $('oEdge').checked = opt.edge;
    IB.sound.set(opt.vol / 100, opt.voice); if (view) view.steady = !opt.shake;
    if (save) store.set('ib-options', JSON.stringify(opt));
  }
  $('vol').oninput = () => { opt.vol = +$('vol').value; useOptions(true); }; $('vol').onchange = () => IB.sound.play('shell');
  [['oVoice', 'voice'], ['oShake', 'shake'], ['oEdge', 'edge']].forEach(([i, k]) => { $(i).onchange = () => { opt[k] = $(i).checked; useOptions(true); }; });
  $('optBtn').onclick = $('optBtn0').onclick = () => { $('options').hidden = false; };
  $('optClose').onclick = () => { $('options').hidden = true; };
  $('guideBtn').onclick = $('optGuide').onclick = () => { $('options').hidden = true; $('guide').hidden = false; IB.fillGuide($('guideBody'), view ? view.nation[me] : +$('soloNation').value || 0); };
  $('guideClose').onclick = () => { $('guide').hidden = true; };
  useOptions(false);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button')) IB.sound.play('click', 0.7); });

  // ---- interface ----
  // Panels are not redrawn while a button in them is held down, or the click would be lost
  let pressing = false;
  ['sel', 'top', 'powers'].forEach(i => $(i).addEventListener('pointerdown', () => { pressing = true; }));
  ['pointerup', 'pointercancel'].forEach(n => window.addEventListener(n, () => setTimeout(() => { pressing = false; }, 0), true));
  let lastSel = '', lastTop = '', lastAlarm = 0, wasLow = false, tab = 'b', cards = [];
  const raw = c => { if (ended) return; if (sim) sim.command(me, c); else if (client) client.send({ t: 'cmd', c }); };
  const mine = key => [...view.blds.values()].some(b => b.owner === me && b.done && IB.BUILDINGS[b.type].key === key);
  const nameOf = key => IB.BUILDINGS[IB.BTYPE[key]].name.toLowerCase();

  // ---- build menu ----
  function makeCards() {
    const box = $('cards'); box.textContent = ''; cards = [];
    const add = (kind, d) => {
      const wrap = el('div', 'card'), b = el('button'), u = el('u'), less = el('button', 'less');
      const N = view.nation[me], cost = kind === 'u' ? IB.price(d.id, N) : d.cost;
      b.append(kind === 'b' ? IB.houseIcon(d.id, N) : IB.icon(kind === 'r' ? IB.TYPE[['arty', 'main', 'truck'][d.id]] : d.id, N), el('span', '', d.name + (kind === 'u' && IB.pair(d.id, N) ? ' x2' : '')), el('small', '', cost), u);
      less.setAttribute('aria-label', 'Cancel one ' + d.name); less.hidden = true;
      const c = { kind, d, wrap, less, u, why: '', cost };
      wrap.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') showTip(c); }); wrap.addEventListener('pointerleave', () => { $('tip').hidden = true; });
      b.onclick = e => {
        b.blur();
        if (c.why) { toast(c.why); return; }
        if (view.state && view.state.m < cost) { toast('Not enough supplies'); return; }
        if (kind === 'r') raw({ k: 'research', r: d.id });
        else if (kind === 'b') { placing(d.id); $('tip').hidden = true; $('side').classList.remove('open'); } else for (let i = 0; i < (e.shiftKey ? 5 : 1); i++) raw({ k: 'train', u: d.id });
      };
      less.onclick = () => { less.blur(); raw(kind === 'r' ? { k: 'unresearch', r: d.id } : { k: 'cancel', u: d.id }); };
      wrap.append(b, less); box.append(wrap); cards.push(c);
    };
    const N0 = view.nation[me];
    IB.BUILDINGS.forEach(d => { if (!d.derrick && (d.nation === undefined || d.nation === N0) && !(d.silo && rules.super === false)) add('b', d); });
    ['rifle', 'rocket', 'engineer', 'sniper', 'truck', 'scout', 'flak', 'light', 'main', 'arty', 'heli', 'jet'].forEach(k => add('u', IB.UNITS[IB.TYPE[k]]));
    IB.UNITS.forEach(d => { if (d.nation === N0 && d.from !== 'none') add('u', d); });
    IB.UPGRADES.forEach((d, id) => add('r', Object.assign({ id, needs: ['lab'] }, d)));
    setTab('b');
  }
  function setTab(k) { tab = k; $('tabB').classList.toggle('on', k === 'b'); $('tabU').classList.toggle('on', k === 'u'); $('tabR').classList.toggle('on', k === 'r'); $('tip').hidden = true; updateCards(); }
  function showTip(c) {
    const t = $('tip'), r = $('side').getBoundingClientRect(), q = c.wrap.getBoundingClientRect(); t.textContent = '';
    t.append(el('b', '', c.d.name), el('small', '', c.kind === 'r' ? c.d.info : IB.INFO[c.d.key]));
    if (c.kind === 'b' && c.d.power) t.append(el('small', '', c.d.power > 0 ? 'Gives ' + c.d.power + ' power' : 'Uses ' + -c.d.power + ' power'));
    if (c.why) t.append(el('small', 'bad', c.why));
    t.hidden = false; t.style.left = Math.max(4, r.left - 244) + 'px'; t.style.top = Math.max(60, Math.min(q.top, innerHeight - t.offsetHeight - 8)) + 'px';
  }
  function updateCards() {
    if (!view) return;
    const s = view.state || { m: 0, q: {} }, hq = [...view.blds.values()].some(b => b.owner === me && b.type === 0);
    for (const c of cards) {
      const miss = c.kind !== 'u' ? (c.d.needs || []).find(k => !mine(k)) : [c.d.from].concat(c.d.needs || []).find(k => !mine(k)), got = c.kind === 'r' && s.up && s.up[c.d.id], q = c.kind === 'u' ? s.q[c.d.id] : c.kind === 'r' && s.res && s.res[0] === c.d.id ? ['', s.res[1]] : null;
      c.why = miss ? 'Needs ' + (/^[aeiou]/.test(nameOf(miss)) ? 'an ' : 'a ') + nameOf(miss) : got ? 'You already have this' : '';
      c.wrap.classList.toggle('done', !!got);
      c.wrap.hidden = c.kind !== tab || (c.kind === 'b' && c.d.id === 0 && hq);
      c.wrap.classList.toggle('off', !!miss); c.wrap.classList.toggle('poor', s.m < c.cost);
      c.less.hidden = !q; if (q && c.less.textContent !== '\u2212' + q[0]) c.less.textContent = '\u2212' + q[0];
      c.u.style.width = (got ? 100 : q ? q[1] : 0) + '%';
    }
  }
  $('tabB').onclick = () => setTab('b'); $('tabU').onclick = () => setTab('u'); $('tabR').onclick = () => setTab('r');
  $('buildBtn').onclick = () => { const o = $('side').classList.toggle('open'); $('buildBtn').classList.toggle('on', o); };

  function placing(type) {
    $('buildBtn').classList.remove('on'); $('placeBar').hidden = type === null; armed = false; if (type !== null) setAim(null);
    if (type === null) { if (view) view.ghost = null; return; }
    view.ghost = { type, tx: 0, ty: 0, why: '', from: null, n: 0 };
    if (document.body.classList.contains('touch')) aimGhost(view.w / 2, view.h * 0.42); else aimGhost(mouse.x, mouse.y);
  }
  function aimGhost(sx, sy) {
    const q = view.ghost, d = IB.BUILDINGS[q.type], p = view.world(sx, sy);
    q.tx = Math.round(p.x / 16 - d.w / 2); q.ty = Math.round(p.y / 16 - d.h / 2);
  }
  function place(keep) {
    const q = view.ghost; if (!q) return;
    if (IB.BUILDINGS[q.type].wall) { // walls are placed as a line, and you keep placing until you cancel
      const f = q.from || { x: q.tx, y: q.ty }, line = IB.wallLine(f.x, f.y, q.tx, q.ty), bad = line.map(([x, y]) => view.problem(q.type, x, y));
      q.from = null;
      if (bad.every(Boolean)) { toast(bad[0] || 'Outside the map'); return; }
      IB.sound.play('place');
      raw({ k: 'build', b: q.type, x: f.x, y: f.y, x2: q.tx, y2: q.ty });
      return;
    }
    const why = view.problem(q.type, q.tx, q.ty);
    if (why) { toast(why); return; }
    IB.sound.play('place');
    raw({ k: 'build', b: q.type, x: q.tx, y: q.ty });
    if (!keep) placing(null);
  }
  $('placeOk').onclick = () => place(false); $('placeNo').onclick = () => placing(null);
  // ---- powers and missile countdowns ----
  let lastPowers = '';
  function setAim(p) { aiming = p; if (view) view.aim = p ? { r: IB.POWERS[p].radius } : null; if (p) { armed = pinging = false; toast((document.body.classList.contains('touch') ? 'Tap' : 'Click') + ' the place on the map'); } }
  function useAim(x, y) { if (!aiming) return false; raw({ k: 'power', p: aiming, x, y }); if (aiming === 'scan') IB.sound.play('scan'); setAim(null); return true; }
  function showPowers(st) {
    $('left').style.top = $('top').offsetHeight + 16 + 'px';
    const pw = (st && !st.spec && st.pw) || {}, sw = (st && st.sw) || [], sig = JSON.stringify([pw, sw, aiming, ended]);
    if (sig === lastPowers || pressing) return;
    lastPowers = sig; const box = $('powers'); box.textContent = '';
    if (ended) return;
    if (aiming && !(pw[aiming] === 0)) setAim(null);
    Object.keys(pw).forEach(k => {
      const P = IB.POWERS[k], n = pw[k], b = el('button', (n === 0 ? 'ready' : '') + (aiming === k ? ' on' : ''), P.name + (n === 0 ? '' : n === -1 ? ': needs a ' + nameOf(P.needs) : n === -2 ? ': switched off' : ' in ' + clockText(n)));
      b.disabled = n !== 0; b.onclick = () => { b.blur(); placing(null); setAim(aiming === k ? null : k); }; box.append(b);
    });
    sw.forEach(([pid, n]) => { const p = byPid(pid); if (pid !== me && p) box.append(el('p', n ? '' : 'bad', p.name + (n ? ': missile in ' + clockText(n) : ': missile ready'))); });
  }
  function hud() {
    view.drawMini($('mini'));
    if (armed && !view.selected.size) armed = false;
    const n = {}; let sig = '';
    view.selected.forEach(id => { const u = view.units.get(id); if (u) { const g = (n[u.type] = n[u.type] || { c: 0, hp: 0 }); g.c++; g.hp += u.hp; } });
    for (const t in n) sig += t + ':' + n[t].c + ':' + Math.round(n[t].hp / n[t].c * 20) + ' ';
    let B = view.blds.get(view.selB);
    if (B && B.owner !== me) { view.selB = 0; B = null; } // it was captured
    if (B) sig = 'B' + B.id + ':' + Math.round(B.hp * 50) + B.done + B.repair + Math.round(B.prog * 20) + selling;
    if (pressing) sig = lastSel;
    if (sig !== lastSel && B) { lastSel = sig; showBuilding(B); } else if (sig !== lastSel) {
      lastSel = sig; const box = $('sel'); box.textContent = '';
      for (const t in n) {
        const b = el('button', 'chip'), hp = n[t].hp / n[t].c, bar = el('u');
        b.title = IB.UNITS[t].name + ': select only these'; b.setAttribute('aria-label', n[t].c + ' ' + IB.UNITS[t].name);
        bar.style.width = Math.round(hp * 100) + '%'; bar.style.background = hp > 0.6 ? '#7ddc4a' : hp > 0.3 ? '#f2c53d' : '#ee4b32';
        b.append(IB.icon(+t, view.nation[me]), el('b', '', n[t].c), bar);
        b.onclick = () => choose([...view.selected].filter(id => { const u = view.units.get(id); return u && u.type === +t; }));
        box.append(b);
      }
      if (!sig) box.append(el('p', '', 'No units selected'));
    }
    updateCards(); showPowers(view.state);
    $('morphBtn').hidden = ![...view.selected].some(i => { const u = view.units.get(i); return u && IB.UNITS[u.type].morph; });
    const st = view.state, low = st && st.mk < st.us; let units = 0; view.units.forEach(u => { if (u.owner === me) units++; });
    if (low && !wasLow) { toast('Low power: build a power plant'); IB.sound.play('alarm', 0.7); IB.sound.say('Low power.'); } wasLow = low;
    const now = performance.now();
    if (now - view.alarm < 500 && now - lastAlarm > 15000) { lastAlarm = now; toast('Your base is under attack'); IB.sound.play('alarm'); IB.sound.say('Our base is under attack.'); }
    if (view.ghost) { const w = view.ghost.why, D = IB.BUILDINGS[view.ghost.type], tap = document.body.classList.contains('touch'), m = D.wall ? (view.ghost.from ? view.ghost.n + (view.ghost.n === 1 ? ' piece, ' : ' pieces, ') + view.ghost.n * D.cost + ' supplies' : tap ? 'tap the start, then the end' : 'drag a line') : tap ? 'tap where to build' : 'click to place'; $('placeText').textContent = D.name + ': ' + (w ? w.toLowerCase() : m); $('placeText').classList.toggle('bad', !!w); }
    const lag = client && client.silent > 2500;
    if (waitUntil) waitText();
    $('pingBtn').classList.toggle('on', pinging);
    const top = (st ? [st.m, st.mk, st.us].join() : '') + units + ping + lag;
    if (top !== lastTop && !pressing) {
      lastTop = top; const box = $('top'); box.textContent = '';
      if (st) { const m = el('b', '', 'Supplies ' + st.m); m.id = 'money'; box.append(m, el('span', low ? 'bad' : '', 'Power ' + st.us + ' / ' + st.mk), el('span', '', 'Units ' + units + ' / ' + IB.MAX_UNITS)); }
      players.forEach(p => {
        const ally = p.id !== me && p.team === byPid(me).team && !p.out && !p.gone, s = el(ally ? 'button' : 'span', ally ? 'ally' : p.out || p.gone ? 'out' : ''), i = el('i');
        i.style.background = IB.NATIONS[p.nation].c[1]; s.append(i, el('b', 'name', p.name + (p.off && !p.gone ? ' (away)' : '')));
        if (ally) { s.title = 'Teammate. Click to send supplies.'; s.onclick = () => gift(p); }
        box.append(s);
      });
      if (client) box.append(el('small', lag ? 'bad' : '', lag ? 'Waiting for the host...' : ping + ' ms'));
    }
    $('amoveBtn').classList.toggle('on', armed); $('boxBtn').classList.toggle('on', boxMode);
    $('view').style.cursor = armed || pinging || aiming ? 'crosshair' : view.hover && view.units.get(view.hover) && view.foe(view.units.get(view.hover).owner) && view.selected.size || view.selected.size && view.blds.get(view.hoverB) && view.foe(view.blds.get(view.hoverB).owner) ? 'crosshair' : 'default';
  }
  let selling = 0, hinted = {};
  function waitText() { $('waitText').textContent = 'Trying to get back in. ' + Math.max(0, Math.ceil((waitUntil - performance.now()) / 1000)) + ' seconds left.' + (byPid(me).out ? '' : ' Your base is still there.'); }
  function showBuilding(b) {
    const d = IB.BUILDINGS[b.type], box = $('sel'), info = el('div'), text = el('div'); box.textContent = ''; info.id = 'info';
    const makes = IB.UNITS.some(u => u.from === d.key && !u.jet), tap = document.body.classList.contains('touch') ? 'Tap' : 'Right-click';
    text.append(el('b', '', d.name), el('small', '', !b.done ? 'Building ' + Math.round(b.prog * 100) + '%' : 'Health ' + Math.round(b.hp * 100) + '%' + (d.derrick ? '. Earns ' + IB.OIL * 60 + ' supplies per minute.' : d.key === 'airfield' ? '. Room for ' + IB.PADS + ' jets.' : '') + (makes ? '. ' + tap + ' the ground to choose where new units go.' : '')));
    info.append(text);
    if (b.done && b.hp < 0.995) { const r = el('button', '', b.repair ? 'Stop repair' : 'Repair'); r.onclick = () => { r.blur(); raw({ k: 'repair', id: b.id }); }; info.append(r); }
    const sure = selling === b.id, s = el('button', '', sure ? 'Confirm sale' : b.done ? 'Sell' : 'Cancel build');
    s.onclick = () => { s.blur(); if (sure || !b.done) { raw({ k: 'sell', id: b.id }); selling = 0; view.selB = 0; } else selling = b.id; };
    if (!d.derrick) info.append(s);
    box.append(info);
  }
  const chooseB = id => { choose([]); view.selB = id; };
  const choose = (ids, add) => { view.selB = 0; selling = 0; if (!add) view.selected.clear(); ids.forEach(id => view.selected.add(id)); armed = false; hint(); };
  const isEng = id => { const u = view.units.get(id); return !!u && !!IB.UNITS[u.type].engineer; };
  // What an engineer can do with a building: capture it, or repair a damaged one of our own
  const engJob = b => { const d = b && b.b && IB.BUILDINGS[b.type]; return !!d && b.done && (b.owner === IB.NEUTRAL || view.foe(b.owner) || (!d.wall && b.hp < 0.995)); };
  function hint() {
    const has = k => [...view.selected].some(i => { const u = view.units.get(i); return u && IB.UNITS[u.type][k]; }), tap = document.body.classList.contains('touch') ? 'tap' : 'right-click';
    const k = ['engineer', 'hacker', 'mech', 'stealth'].find(q => !hinted[q] && has(q));
    if (!k) return;
    hinted[k] = true;
    toast({ engineer: 'Engineer: ' + tap + ' an oil derrick or enemy building to capture it, or your own to repair it', hacker: 'Hacker: leave alone to earn supplies, or ' + tap + ' an enemy building to switch it off', mech: 'Storm mech: Transform to fly, and again to land', stealth: 'Stealth bomber: ' + tap + ' a target, and it returns to reload' }[k]);
  }
  const own = () => [...view.units.values()].filter(u => u.owner === me);
  function send(c) {
    c.ids = [...view.selected];
    if (!c.ids.length || ended) return;
    if (sim) sim.command(me, c); else if (client) client.send({ t: 'cmd', c });
  }
  function pickB(sx, sy) {
    const p = view.world(sx, sy); let hit = null;
    view.blds.forEach(b => { const d = IB.BUILDINGS[b.type]; if (p.x >= b.tx * 16 && p.x < (b.tx + d.w) * 16 && p.y >= b.ty * 16 - 10 && p.y < (b.ty + d.h) * 16) hit = b; });
    return hit;
  }
  function order(x, y, target, q) {
    const B = view.blds.get(view.selB);
    if (B && B.owner === me) { if (IB.UNITS.some(u => u.from === IB.BUILDINGS[B.type].key)) { raw({ k: 'rally', id: B.id, x, y }); view.mark(x, y); } return; }
    if (!view.selected.size) { armed = false; return; }
    const trucks = [...view.selected].filter(i => { const u = view.units.get(i); return u && IB.UNITS[u.type].truck; });
    if (trucks.length && !armed) {
      const dep = view.depots.findIndex(d => d.amt > 0 && x >= d.x * 16 - 4 && x < (d.x + d.w) * 16 + 4 && y >= d.y * 16 - 8 && y < (d.y + d.h) * 16 + 4 && view.known(d.x + 1, d.y));
      const home = target && target.b && target.owner === me && IB.BUILDINGS[target.type].dock;
      if (dep >= 0 || home) { raw({ k: 'harvest', ids: trucks, dep: dep >= 0 ? dep : undefined, q }); view.mark(x, y); if (trucks.length === view.selected.size) return; }
    }
    const engs = armed ? [] : [...view.selected].filter(isEng);
    if (engs.length && engJob(target)) {
      raw({ k: 'enter', ids: engs, id: target.id, q }); view.mark(target.x, target.y, view.foe(target.owner));
      if (engs.length === view.selected.size || !view.foe(target.owner)) return;
    }
    const hacks = armed ? [] : [...view.selected].filter(i => { const u = view.units.get(i); return u && IB.UNITS[u.type].hacker; });
    if (hacks.length && target && target.b && target.done && view.foe(target.owner) && !IB.BUILDINGS[target.type].wall) {
      raw({ k: 'hack', ids: hacks, id: target.id, q }); view.mark(target.x, target.y, true);
      if (hacks.length === view.selected.size) return;
    }
    IB.sound.play('order', 0.8);
    if (target && view.foe(target.owner)) { send({ k: 'attack', tid: target.id, x: target.x, y: target.y, q }); view.mark(target.x, target.y, true); }
    else { send({ k: armed ? 'amove' : 'move', x, y, q }); view.mark(x, y, armed); }
    if (!q) armed = false;
  }
  function gift(p) {
    $('giftText').textContent = 'To ' + p.name; const row = $('giftRow'); row.textContent = '';
    [500, 1000, 2500].forEach(n => { const b = el('button', '', n); b.onclick = () => raw({ k: 'give', to: p.id, n }); row.append(b); });
    $('gift').hidden = false;
  }
  $('giftNo').onclick = () => { $('gift').hidden = true; };
  const sendPing = (x, y) => { raw({ k: 'ping', x, y }); pinging = false; };
  $('pingBtn').onclick = () => { setAim(null); pinging = !pinging; armed = false; };
  const morph = () => { const ids = [...view.selected].filter(i => { const u = view.units.get(i); return u && IB.UNITS[u.type].morph; }); if (ids.length) raw({ k: 'morph', ids }); };
  $('morphBtn').onclick = morph;
  const stop = () => { send({ k: 'stop' }); armed = false; };
  const arm = () => { if (view.selected.size) armed = !armed; };
  const fighters = us => { const f = us.filter(u => IB.UNITS[u.type].weapon); return (f.length ? f : us).map(u => u.id); };
  const army = () => choose(fighters(own()));
  $('amoveBtn').onclick = arm; $('stopBtn').onclick = stop; $('armyBtn').onclick = army;
  $('boxBtn').onclick = () => { boxMode = !boxMode; };
  $('clearBtn').onclick = () => choose([]);

  function pick(sx, sy, slack) {
    const p = view.world(sx, sy); let best = null, bd = 1e9;
    view.units.forEach(u => { const d = Math.hypot(u.x - p.x, u.y - u.alt - p.y) - IB.UNITS[u.type].r; if (d < slack && d < bd) { bd = d; best = u; } });
    return best;
  }
  const any = (x, y, slack) => pick(x, y, slack) || pickB(x, y);
  function boxSelect(b, add) {
    const p = view.world(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1)), q = view.world(Math.max(b.x0, b.x1), Math.max(b.y0, b.y1));
    choose(fighters(own().filter(u => u.x > p.x - 3 && u.x < q.x + 3 && u.y - u.alt > p.y - 3 && u.y - u.alt < q.y + 3)), add);
  }
  let lastTap = { t: 0, type: -1 };
  function clickUnit(u, add) {
    const now = performance.now();
    if (now - lastTap.t < 350 && lastTap.type === u.type) choose(own().filter(o => o.type === u.type && view.visible(o.x, o.y)).map(o => o.id), add);
    else if (add && view.selected.has(u.id)) view.selected.delete(u.id);
    else choose([u.id], add);
    lastTap = { t: now, type: u.type };
  }

  // ---- mouse and touch ----
  const cv = $('view'), fingers = new Map(); let drag = null, pinch = null;
  function resetTouch() { if (drag) clearTimeout(drag.hold); fingers.clear(); drag = pinch = null; pressing = false; }
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    if (!view) return;
    cv.setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse') {
      if (aiming && e.button === 0) { const p = view.world(e.clientX, e.clientY); useAim(p.x, p.y); return; }
      if (aiming && e.button === 2) { setAim(null); return; }
      if (pinging && e.button === 0) { const p = view.world(e.clientX, e.clientY); sendPing(p.x, p.y); return; }
      if (view.ghost && e.button === 0) {
        aimGhost(e.clientX, e.clientY);
        if (IB.BUILDINGS[view.ghost.type].wall) { view.ghost.from = { x: view.ghost.tx, y: view.ghost.ty }; drag = { k: 'wall' }; } else place(e.shiftKey);
        return;
      }
      if (view.ghost && e.button === 2) { placing(null); return; }
      if (e.button === 0 && armed) { const p = view.world(e.clientX, e.clientY); order(p.x, p.y, any(e.clientX, e.clientY, 3), e.shiftKey); return; }
      if (e.button === 0) drag = { k: 'box', x: e.clientX, y: e.clientY };
      else if (e.button === 1) { e.preventDefault(); drag = { k: 'pan', x: e.clientX, y: e.clientY }; }
      else if (e.button === 2) { const p = view.world(e.clientX, e.clientY); armed = false; order(p.x, p.y, any(e.clientX, e.clientY, 3), e.shiftKey); }
      return;
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) {
      drag = { k: 'tap', x: e.clientX, y: e.clientY };
      const d = drag; // press and hold, then drag, also draws a selection box
      d.hold = setTimeout(() => { if (drag === d && d.k === 'tap') { d.k = 'box'; if (navigator.vibrate) navigator.vibrate(25); view.box = { x0: d.x, y0: d.y, x1: d.x, y1: d.y }; } }, 380);
    } else if (fingers.size === 2) {
      if (drag) clearTimeout(drag.hold);
      drag = null; view.box = null;
      const [a, b] = [...fingers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: view.zf, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  });
  cv.addEventListener('pointermove', e => {
    if (!view) return;
    const x = e.clientX, y = e.clientY, pan = () => { const s = view.dpr / view.zoom; view.pan((drag.x - x) * s, (drag.y - y) * s); drag.x = x; drag.y = y; };
    if (e.pointerType === 'mouse') {
      mouse.x = x; mouse.y = y; mouse.inside = true;
      if (view.aim) Object.assign(view.aim, view.world(x, y));
      if (drag && drag.k === 'wall' && e.buttons & 2) { placing(null); drag = null; } // right button during a wall drag
      const u = pick(x, y, 3), b = u ? null : pickB(x, y); view.hover = u ? u.id : 0; view.hoverB = b ? b.id : 0;
      if (drag && drag.k === 'pan') pan();
      else if (drag && drag.k === 'box' && (view.box || Math.hypot(x - drag.x, y - drag.y) > 5)) view.box = { x0: drag.x, y0: drag.y, x1: x, y1: y };
      return;
    }
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x, y });
    if (pinch && fingers.size === 2) {
      const [a, b] = [...fingers.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, s = view.dpr / view.zoom;
      view.pan((pinch.x - mx) * s, (pinch.y - my) * s); pinch.x = mx; pinch.y = my;
      view.setZoom(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(20, pinch.d), mx, my);
    } else if (drag) {
      if (drag.k === 'tap' && Math.hypot(x - drag.x, y - drag.y) > 10) { clearTimeout(drag.hold); drag.k = boxMode ? 'box' : 'pan'; }
      if (drag.k === 'pan') pan();
      else if (drag.k === 'box') view.box = { x0: drag.x, y0: drag.y, x1: x, y1: y };
    }
  });
  const up = e => {
    if (!view) return;
    const d = drag, cancel = e.type === 'pointercancel';
    if (e.pointerType === 'mouse') {
      drag = null;
      if (d && d.k === 'wall') { if (view.ghost && view.ghost.from) { if (cancel) view.ghost.from = null; else { aimGhost(e.clientX, e.clientY); place(true); } } return; }
      if (!d || d.k !== 'box' || cancel) { view.box = null; return; }
      if (view.box) { boxSelect(view.box, e.shiftKey); view.box = null; return; }
      const u = pick(e.clientX, e.clientY, 3);
      const b = u ? null : pickB(e.clientX, e.clientY);
      if (u && u.owner === me) clickUnit(u, e.shiftKey); else if (b && b.owner === me) chooseB(b.id); else if (!e.shiftKey) choose([]);
      return;
    }
    fingers.delete(e.pointerId);
    if (d) clearTimeout(d.hold);
    if (pinch) { if (!fingers.size) pinch = null; return; }
    drag = null;
    if (!d || cancel) { view.box = null; return; }
    if (d.k === 'box') { if (view.box) boxSelect(view.box); view.box = null; boxMode = false; return; }
    if (d.k !== 'tap') return;
    if (aiming) { const p = view.world(e.clientX, e.clientY); useAim(p.x, p.y); return; }
    if (pinging) { const p = view.world(e.clientX, e.clientY); sendPing(p.x, p.y); return; }
    if (view.ghost) { const q = view.ghost; aimGhost(e.clientX, e.clientY); if (IB.BUILDINGS[q.type].wall && !q.from) q.from = { x: q.tx, y: q.ty }; return; }
    const u = pick(e.clientX, e.clientY, 9), p = view.world(e.clientX, e.clientY), b = u ? null : pickB(e.clientX, e.clientY);
    const trucks = [...view.selected].some(i => { const q = view.units.get(i); return q && IB.UNITS[q.type].truck; });
    if (u && u.owner === me) clickUnit(u);
    else if (b && b.owner === me && !(trucks && IB.BUILDINGS[b.type].dock) && !([...view.selected].some(isEng) && engJob(b))) chooseB(b.id);
    else order(p.x, p.y, u || b);
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; if (view && view.ghost && e.target === cv) aimGhost(mouse.x, mouse.y); } });
  document.addEventListener('mouseleave', () => { mouse.inside = false; });
  cv.addEventListener('wheel', e => { e.preventDefault(); if (view) view.setZoom(view.zoom + (e.deltaY < 0 ? 1 : -1) * Math.max(1, Math.round(view.dpr / 2)), e.clientX, e.clientY); }, { passive: false });

  const mini = $('mini');
  const miniAt = e => { const r = mini.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * view.map.pw, y: (e.clientY - r.top) / r.height * view.map.ph }; };
  const miniGo = e => { const p = miniAt(e); view.cam.x = p.x; view.cam.y = p.y; view.clamp(); };
  mini.addEventListener('contextmenu', e => e.preventDefault());
  mini.addEventListener('pointerdown', e => { mini.setPointerCapture(e.pointerId); if (aiming && e.button === 2) setAim(null); else if (aiming) { const p = miniAt(e); useAim(p.x, p.y); } else if (pinging) { const p = miniAt(e); sendPing(p.x, p.y); } else if (e.button === 2 || (armed && e.button === 0)) { const p = miniAt(e); order(p.x, p.y, null, e.shiftKey); } else miniGo(e); });
  mini.addEventListener('pointermove', e => { if (e.buttons & 1 && !armed) miniGo(e); });

  // ---- keyboard ----
  let lastGroup = { n: 0, t: 0 };
  const home = () => { const m = [...view.blds.values()].filter(b => b.owner === me), h = m.find(b => b.type === 0) || m[0]; if (h) { view.cam.x = h.x; view.cam.y = h.y; view.clamp(); } };
  const center = ids => { const us = ids.map(i => view.units.get(i)).filter(Boolean); if (us.length) { view.cam.x = us.reduce((s, u) => s + u.x, 0) / us.length; view.cam.y = us.reduce((s, u) => s + u.y, 0) / us.length; view.clamp(); } };
  window.addEventListener('keydown', e => {
    if (!view || e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    if (typing && (e.code !== 'Escape' || $('options').hidden)) return;
    if (!$('options').hidden || !$('guide').hidden) { if (e.code === 'Escape') $('options').hidden = $('guide').hidden = true; return; }
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (e.code.startsWith('Arrow')) { keys.add(e.code); e.preventDefault(); }
    else if (digit) {
      const n = digit[1], now = performance.now();
      if (e.shiftKey) { groups[n] = [...view.selected]; toast('Group ' + n + ' saved'); return; }
      const ids = (groups[n] || []).filter(i => view.units.has(i));
      if (!ids.length) return;
      choose(ids); if (lastGroup.n === n && now - lastGroup.t < 400) center(ids);
      lastGroup = { n, t: now };
    } else if (e.repeat) return;
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') { if (e.target.tagName !== 'BUTTON') { e.preventDefault(); openChat(); } }
    else if (e.code === 'KeyT') morph();
    else if (e.code === 'KeyQ') { const a = view.lastAlert; if (a) { view.cam.x = a.x; view.cam.y = a.y; view.clamp(); } }
    else if (e.code === 'KeyH') home();
    else if (e.code === 'KeyA') arm();
    else if (e.code === 'KeyS') stop();
    else if (e.code === 'KeyE') army();
    else if (e.code === 'Space') { e.preventDefault(); if (view.selected.size) center([...view.selected]); else home(); }
    else if (e.code === 'KeyG') { if (allies().length) pinging = !pinging; }
    else if (e.code === 'KeyB') setTab({ b: 'u', u: 'r', r: 'b' }[tab]);
    else if (e.code === 'Escape') { if (aiming) setAim(null); else if (pinging) pinging = false; else if (view.ghost) placing(null); else if (armed) armed = false; else choose([]); }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouse.inside = false; });
  window.addEventListener('resize', () => { if (view) view.resize(); });
  function scroll(dt) {
    let x = keys.has('ArrowRight') - keys.has('ArrowLeft'), y = keys.has('ArrowDown') - keys.has('ArrowUp');
    if (opt.edge && mouse.inside && !drag) { const m = 6; if (mouse.x < m) x = -1; if (mouse.x > view.w - m) x = 1; if (mouse.y < m) y = -1; if (mouse.y > view.h - m) y = 1; }
    const v = 750 * view.dpr / view.zoom * dt; if (x || y) view.pan(x * v, y * v);
  }
  // Buttons keep focus after a click, which would make the space bar press them again
  document.querySelectorAll('#game button').forEach(b => b.addEventListener('click', () => b.blur()));
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  if (typeof Peer === 'undefined') say('menuMsg', 'The lib folder is missing, so only practice will work.', true);

  IB.debug = { get sim() { return sim; }, get view() { return view; }, get players() { return players; }, cut() { if (client) client.fail('Lost connection to the host.'); } };
})();
