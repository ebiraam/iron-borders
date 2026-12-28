// Iron Borders - connecting players.
// Browsers talk directly to each other (WebRTC), or through the launcher's relay (relay.js).
// Text messages are JSON, snapshots are binary.
(function () {
  'use strict';
  const IB = window.IB, PREFIX = 'ironborders-v' + IB.VERSION + '-';
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', TIMEOUT = 15000;

  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => LETTERS[b % LETTERS.length]).join('');
  const parse = s => { try { const m = JSON.parse(s); return m && typeof m === 'object' ? m : null; } catch (e) { return null; } };
  const explain = e => ({
    'relay-lost': 'The launcher window was closed, so the match ended.',
    'relay-down': 'Could not reach the game link. Check that the launcher window is still open on the host PC.',
    'peer-unavailable': 'No room found with that code. Check the letters and that the host is still in the lobby.',
    'browser-incompatible': 'This browser does not support multiplayer. Try Chrome, Edge, Firefox or Safari.',
    network: 'Could not reach the connection service. Check your internet.',
    'server-error': 'The connection service is not answering. Try again in a minute.',
    'socket-error': 'Could not reach the connection service. Check your internet.'
  }[e && e.type] || 'Connection problem' + (e && e.type ? ' (' + e.type + ')' : '') + '. Try again.');

  // cb: open(code)
  //     join(name) -> { pid } or { why }      a new player asks to join
  //     rejoin(token) -> pid or null          a dropped player comes back
  //     joined(pid, back), leave(pid, onPurpose), message(pid, msg), error(text)
  class Host {
    constructor(cb) { this.cb = cb; this.links = new Map(); this.tries = 0; this.start(); }
    start() {
      const code = newCode(), peer = (this.peer = IB.makePeer(PREFIX + code));
      peer.on('open', () => { if (this.code) return; this.code = code; this.cb.open(code); }); // fires again after a reconnect
      peer.on('connection', c => this.accept(c));
      peer.on('disconnected', () => { if (!this.closed) setTimeout(() => { if (!this.closed && !peer.destroyed) peer.reconnect(); }, 2000); });
      peer.on('error', e => {
        if (this.closed) return;
        if (e.type === 'unavailable-id' && !this.code && this.tries++ < 5) { peer.destroy(); this.start(); return; }
        if (!this.code || e.type === 'relay-lost') this.cb.error(explain(e));
      });
      if (!this.timer) this.timer = setInterval(() => {
        const now = performance.now();
        this.links.forEach((l, pid) => { if (now - l.seen > TIMEOUT) this.drop(pid, false); });
      }, 2000);
    }
    accept(conn) {
      let pid = null, dead = false;
      conn.on('data', raw => {
        if (dead || typeof raw !== 'string' || raw.length > 20000) return;
        const m = parse(raw);
        if (!m) return;
        if (pid === null) {
          if (m.t !== 'hi') return;
          const refuse = why => { dead = true; conn.send(JSON.stringify({ t: 'no', why })); setTimeout(() => conn.close(), 800); };
          if (m.v !== IB.VERSION) return refuse('You and the host have different versions of the game.');
          let back = false;
          if (typeof m.token === 'string') {
            const old = this.cb.rejoin(m.token);
            if (old === null) return refuse('That match is over, or your place in it is gone.');
            pid = old; back = true;
            const l = this.links.get(pid); // the old connection may not have noticed yet that it is dead
            this.links.delete(pid);
            if (l && l.conn.open) { // or it is a second tab: tell it to stop, so the two do not fight over the seat
              l.conn.send(JSON.stringify({ t: 'no', why: 'You opened this match in another tab.' }));
              setTimeout(() => l.conn.close(), 800);
            }
          } else {
            const r = this.cb.join(String(m.name || '').trim().slice(0, 16));
            if (r.why) return refuse(r.why);
            pid = r.pid;
          }
          this.links.set(pid, { conn, seen: performance.now() });
          this.cb.joined(pid, back);
          return;
        }
        const l = this.links.get(pid);
        if (!l || l.conn !== conn) return;
        l.seen = performance.now();
        if (m.t === 'ping') conn.send(JSON.stringify({ t: 'pong', at: m.at }));
        else if (m.t === 'bye') this.drop(pid, true);
        else this.cb.message(pid, m);
      });
      const gone = () => { const l = this.links.get(pid); if (l && l.conn === conn) this.drop(pid, false); };
      conn.on('close', gone);
      conn.on('error', gone);
    }
    drop(pid, onPurpose) {
      const l = this.links.get(pid);
      if (!l) return;
      this.links.delete(pid);
      try { l.conn.close(); } catch (e) { /* already closed */ }
      if (!this.closed) this.cb.leave(pid, onPurpose);
    }
    kick(pid) {
      const l = this.links.get(pid);
      if (!l) return;
      this.to(pid, { t: 'no', why: 'The host removed you from the room.' });
      this.links.delete(pid);
      setTimeout(() => l.conn.close(), 800);
      this.cb.leave(pid, true);
    }
    to(pid, m) { const l = this.links.get(pid); if (l && l.conn.open) l.conn.send(JSON.stringify(m)); }
    all(m) { this.links.forEach((l, pid) => this.to(pid, m)); }
    binary(pid, b) {
      const l = this.links.get(pid);
      // Skip a snapshot for anyone whose connection is backed up
      if (l && l.conn.open && !(l.conn.dataChannel && l.conn.dataChannel.bufferedAmount > 200000)) l.conn.send(b);
    }
    close() {
      if (this.closed) return;
      this.all({ t: 'bye' });
      this.closed = true; clearInterval(this.timer);
      setTimeout(() => this.peer.destroy(), 300);
    }
  }

  // cb: message(obj), snapshot(buffer), ping(ms), lost(text, final)
  // final is true when trying again makes no sense
  class Client {
    constructor(code, name, token, cb) {
      this.cb = cb; this.last = performance.now();
      const peer = (this.peer = IB.makePeer());
      this.giveUp = setTimeout(() => this.fail('Could not connect to the host. One of the networks may be blocking direct connections. The host can use "Play online" instead.'), token ? 9000 : 20000);
      peer.on('open', () => {
        if (this.conn || this.closed) return;
        const conn = (this.conn = peer.connect(PREFIX + code, { serialization: 'raw', reliable: true }));
        let quiet = 0;
        conn.on('open', () => {
          clearTimeout(this.giveUp);
          this.last = performance.now();
          this.send({ t: 'hi', name, token, v: IB.VERSION });
          this.timer = setInterval(() => {
            this.send({ t: 'ping', at: performance.now() });
            quiet = this.silent > 8000 ? quiet + 1 : 0; // twice, so a page that just woke up can catch up first
            if (quiet > 1) this.fail('Lost connection to the host.');
          }, 1000);
        });
        conn.on('data', d => {
          if (this.closed) return;
          this.last = performance.now();
          if (d instanceof ArrayBuffer) { cb.snapshot(d); return; }
          const m = typeof d === 'string' ? parse(d) : null;
          if (!m) return;
          if (m.t === 'pong') cb.ping(performance.now() - m.at);
          else if (m.t === 'no') this.fail(String(m.why), true);
          else if (m.t === 'bye') this.fail('The host ended the game.', true);
          else cb.message(m);
        });
        conn.on('close', () => this.fail('Lost connection to the host.'));
      });
      peer.on('error', e => { if (!this.conn || !this.conn.open) this.fail(explain(e)); });
    }
    get silent() { return performance.now() - this.last; }
    send(m) { if (this.conn && this.conn.open) this.conn.send(JSON.stringify(m)); }
    fail(text, final) { if (this.closed) return; this.shut(); this.cb.lost(text, !!final); }
    shut() { this.closed = true; clearTimeout(this.giveUp); clearInterval(this.timer); setTimeout(() => this.peer.destroy(), 300); }
    close() { if (this.closed) return; this.send({ t: 'bye' }); this.shut(); }
  }
  IB.Host = Host; IB.Client = Client;
})();
