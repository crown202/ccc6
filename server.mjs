// The VLESS-over-WebSocket proxy node, as a Prisma Compute service.
//
// On Compute the Cloudflare tunnel (start.sh's `cloudflared run`) has no
// role: the platform routes the public URL to this service's port directly.
// Everything else about the node is kept: the same VLESS inbound over a
// WebSocket at /vless, authenticated with the UUID secret, proxying TCP
// connections out ("direct" outbound).

import http from 'node:http';
import net from 'node:net';
import { WebSocketServer } from 'ws';
import service from './service.mjs';

const WS_PATH = '/vless';
const LISTEN_HOST = '0.0.0.0';

const { uuid } = service.input();
const port = service.port();

// The VLESS inbound authenticates users by a 16-byte UUID. The connection
// password arrives as a secret box; read its text once, here.
const expectedUser = uuidBytes(uuid.expose());

function uuidBytes(text) {
  if (typeof text !== 'string') return null;
  const hex = text.trim().toLowerCase().replaceAll('-', '');
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return Buffer.from(hex, 'hex');
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('ccc6 proxy node\n');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname !== WS_PATH) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

server.listen(port, LISTEN_HOST, () => {
  console.log(`vless-ws inbound listening on ${LISTEN_HOST}:${port}${WS_PATH}`);
});

wss.on('connection', (ws) => {
  ws.binaryType = 'nodebuffer';

  let target = null;
  let headerDone = false;
  const pending = [];
  let pendingBytes = 0;

  const fail = () => {
    try {
      ws.close();
    } catch {}
    if (target) target.destroy();
  };

  ws.on('close', () => {
    if (target) target.destroy();
  });
  ws.on('error', fail);
  ws.on('message', (data) => {
    if (headerDone) {
      if (target) target.write(data);
      return;
    }
    pending.push(data);
    pendingBytes += data.length;
    const buf = Buffer.concat(pending);

    // VLESS request: version(1) uuid(16) addonsLen(1) addons(n) cmd(1) port(2) addrType(1) addr
    if (buf.length < 18) return;
    if (buf[0] !== 0) return fail();
    if (!expectedUser || !buf.subarray(1, 17).equals(expectedUser)) return fail();
    const addonsLen = buf[17];
    const cmdAt = 18 + addonsLen;
    if (buf.length < cmdAt + 1) return;
    if (buf[cmdAt] !== 1) return fail(); // TCP connect only; the direct outbound
    if (buf.length < cmdAt + 3) return;
    const port = buf.readUInt16BE(cmdAt + 1);
    const addrTypeAt = cmdAt + 3;
    const addrType = buf[addrTypeAt];
    let addr;
    let addrEnd;
    if (addrType === 1) {
      // IPv4
      if (buf.length < addrTypeAt + 5) return;
      addr = Array.from(buf.subarray(addrTypeAt + 1, addrTypeAt + 5)).join('.');
      addrEnd = addrTypeAt + 5;
    } else if (addrType === 2) {
      // Domain
      if (buf.length < addrTypeAt + 2) return;
      const len = buf[addrTypeAt + 1];
      if (buf.length < addrTypeAt + 2 + len) return;
      addr = buf.toString('latin1', addrTypeAt + 2, addrTypeAt + 2 + len);
      addrEnd = addrTypeAt + 2 + len;
    } else if (addrType === 3) {
      // IPv6
      if (buf.length < addrTypeAt + 17) return;
      const octets = buf.subarray(addrTypeAt + 1, addrTypeAt + 17);
      const groups = [];
      for (let i = 0; i < 16; i += 2) groups.push(octets.readUInt16BE(i).toString(16));
      addr = groups.join(':');
      addrEnd = addrTypeAt + 17;
    } else {
      return fail();
    }

    const rest = buf.subarray(addrEnd);
    headerDone = true;
    target = net.connect({ host: addr, port }, () => {
      // VLESS response: version 0, no addons.
      ws.send(Buffer.from([0, 0]));
      if (rest.length > 0) target.write(rest);
    });
    target.on('data', (chunk) => ws.send(chunk));
    target.on('error', fail);
    target.on('close', () => {
      try {
        ws.close();
      } catch {}
    });
  });
});
