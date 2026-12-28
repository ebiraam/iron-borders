// Iron Borders - playing through the launcher's relay instead of a direct connection.
// RelayPeer imitates the few parts of PeerJS that net.js uses, so the game code is the same.
(function () {
  'use strict';
  const IB = window.IB, enc = new TextEncoder(), dec = new TextDecoder();
  const TEXT = 0, BIN = 1, OPEN = 2, CLOSE = 3; // message kinds on the host's link

  class Events {
    constructor() { this.h = {}; }
    on(n, f) { (this.h[n] = this.h[n] || []).push(f); }
    emit(n, v) { (this.h[n] || []).forEach(f => f(v)); }
  }
  const socket = (role, id) => {
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/relay/' + role + '/' + id);
    ws.binaryType = 'arraybuffer';
    return ws;
  };

  class RelayPeer extends Events {
    constructor(id) {
      super();
      if (typeof id !== 'string') { setTimeout(() => this.emit('open'), 0); return; }
      const ws = (this.ws = socket('host', id)), conns = new Map();
      let ready = false;
      ws.onmessage = e => {
        if (!ready) { ready = true; this.emit('open', id); return; } // the first message is the relay's "ok"
        const v = new DataView(e.data), gid = v.getUint16(0), kind = v.getUint8(2), body = e.data.slice(3);
        if (kind === OPEN) {
          const c = new Events(), put = (k, bytes) => {
            if (!c.open || ws.readyState !== 1) return;
            const m = new Uint8Array(3 + bytes.length);
            m[0] = gid >> 8; m[1] = gid & 255; m[2] = k; m.set(bytes, 3); ws.send(m);
          };
          c.open = true; c.dataChannel = ws; // ws also has bufferedAmount
          c.send = d => (typeof d === 'string' ? put(TEXT, enc.encode(d)) : put(BIN, new Uint8Array(d)));
          c.close = () => { if (!c.open) return; put(CLOSE, new Uint8Array(0)); c.open = false; conns.delete(gid); c.emit('close'); };
          conns.set(gid, c); this.emit('connection', c); return;
        }
        const c = conns.get(gid);
        if (!c) return;
        if (kind === CLOSE) { c.open = false; conns.delete(gid); c.emit('close'); }
        else c.emit('data', kind === TEXT ? dec.decode(body) : body);
      };
      ws.onclose = e => {
        if (this.destroyed) return;
        conns.forEach(c => { c.open = false; c.emit('close'); });
        this.emit('error', { type: ready ? 'relay-lost' : e.code === 4009 ? 'unavailable-id' : 'relay-down' });
      };
    }
    connect(id) {
      const ws = (this.ws = socket('guest', id)), c = new Events();
      c.open = false;
      ws.onmessage = e => { if (!c.open) { c.open = true; c.emit('open'); } else c.emit('data', e.data); };
      ws.onclose = e => {
        if (c.open) { c.open = false; c.emit('close'); }
        else if (!this.destroyed) this.emit('error', { type: e.code === 4004 ? 'peer-unavailable' : 'relay-down' });
      };
      c.send = d => { if (ws.readyState === 1) ws.send(d); };
      c.close = () => ws.close();
      return c;
    }
    reconnect() { /* the relay link does not need this */ }
    destroy() { this.destroyed = true; if (this.ws) this.ws.close(); }
  }

  IB.relay = null; // { url } when the page came from one of the launchers
  IB.ready = !location.protocol.startsWith('http') ? Promise.resolve() :
    fetch('/info', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(i => { if (i && i.relay) IB.relay = { url: String(i.url || location.origin) }; }).catch(() => {});
  IB.makePeer = id => (IB.relay ? new RelayPeer(id) : id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 }));
})();
