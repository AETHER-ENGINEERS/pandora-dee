// Finding the home host on the house's network: an installer (or any client) asks with one small UDP message, and each
// host listening answers with where it is and who lives there, so the person picks one instead of typing an address.
//
//   ask:    the bytes "pandora-dee-host?" to UDP port 47741 (broadcast, or one address)
//   answer: JSON { app: "pandora-dee-host", version, name, port, residents: [{ id, name }], https: false }
//
// It answers only the house's own network, the tailnet and this computer (places.cjs), and only with what an unpaired
// device already sees at /host/hello: names, never keys, chats or anything of theirs. A host that listens on this
// computer only (no --lan) answers this computer only, so it can't be seen from the network.
'use strict';
const dgram = require('node:dgram');
const { placeOf } = require('./places.cjs');

const PORT = 47741;
const ASK = 'pandora-dee-host?';

/** opts: { port?, onlyHere: bool, info() → { name, port, version, residents: [{ id, name }] }, extra?: trusted ranges, log? } */
function createDiscovery(opts) {
  const log = opts.log || (() => {});
  const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  sock.on('message', (msg, from) => {
    if (msg.length > 64 || msg.toString('utf8').trim() !== ASK) return;
    const place = placeOf(from.address, opts.extra || []);
    if (place === 'elsewhere' || (opts.onlyHere && place !== 'this machine')) return;
    let i; try { i = opts.info(); } catch { return; }
    const answer = Buffer.from(JSON.stringify({ app: 'pandora-dee-host', version: i.version, name: i.name, port: i.port, residents: (i.residents || []).map((r) => ({ id: r.id, name: r.name })), https: false }));
    sock.send(answer, from.port, from.address, () => {});
  });
  sock.on('error', (e) => { log(`  (finding on the network is off: ${e.code === 'EADDRINUSE' ? 'its port is in use by another host here' : 'it could not start'})`); try { sock.close(); } catch { /* gone */ } });
  sock.bind(opts.port || PORT, opts.onlyHere ? '127.0.0.1' : '0.0.0.0');
  return { close: () => { try { sock.close(); } catch { /* gone */ } } };
}

/** Ask the network (and this computer) for hosts, for waitMs. → [{ address, port, name, version, residents }] */
function findHosts({ waitMs = 1500, port = PORT, also = [] } = {}) {
  return new Promise((resolve) => {
    const found = new Map();
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('message', (msg, from) => {
      let o; try { o = JSON.parse(msg.toString('utf8')); } catch { return; }
      if (!o || o.app !== 'pandora-dee-host') return;
      found.set(`${from.address}:${o.port}`, { address: from.address, port: o.port, name: o.name, version: o.version, residents: o.residents || [] });
    });
    sock.on('error', () => resolve([...found.values()]));
    sock.bind(0, () => {
      try { sock.setBroadcast(true); } catch { /* one address only */ }
      for (const a of ['255.255.255.255', '127.0.0.1', ...also]) sock.send(ASK, port, a, () => {});
      setTimeout(() => { try { sock.close(); } catch { /* gone */ } resolve([...found.values()]); }, waitMs);
    });
  });
}

module.exports = { createDiscovery, findHosts, PORT, ASK };
