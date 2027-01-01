import { WebSocketServer } from 'ws';

const SIGNALS = ['call', 'accept', 'reject', 'offer', 'answer', 'ice', 'end'];

export function attachWsSignaling({ server, sockets, key, one, verify }) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 128 * 1024 });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref?.();
  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws) => {
    let user;
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    const authTimer = setTimeout(() => {
      if (!user) ws.close(4002);
    }, 10_000);
    authTimer.unref?.();

    ws.on('message', async (raw) => {
      try {
        const m = JSON.parse(raw);
        if (!user) {
          user = await verify(m.token);
          clearTimeout(authTimer);
          sockets.get(key(user))?.close();
          sockets.set(key(user), ws);
          return ws.readyState === 1 && ws.send(JSON.stringify({ type: 'ready' }));
        }
        if (!SIGNALS.includes(m.type)) return;

        let target;
        let contactId;
        if (user.kind === 'child') {
          contactId = m.to;
          const c = await one('SELECT busy,is_self FROM contacts WHERE id=$1 AND parent_id=$2', [contactId, user.fam]);
          if (!c) return;
          target = sockets.get(
            c.is_self
              ? key({ fam: user.fam, kind: 'parent' })
              : key({ fam: user.fam, kind: 'contact', cid: contactId })
          );
          if (m.type === 'call' && (c.busy || !target || target.readyState !== 1)) {
            return ws.readyState === 1 && ws.send(JSON.stringify({ type: 'busy', from: contactId }));
          }
        } else {
          if (user.kind === 'contact') {
            contactId = user.cid;
          } else {
            const self = await one('SELECT id FROM contacts WHERE id=$1 AND parent_id=$2 AND is_self', [m.to, user.fam]);
            if (!self) return;
            contactId = self.id;
          }
          if (m.type === 'call') return;
          target = sockets.get(key({ fam: user.fam, kind: 'child' }));
        }
        if (target?.readyState === 1) {
          target.send(JSON.stringify({ type: m.type, from: contactId, data: m.data }));
        }
      } catch {
        ws.close(4001);
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      if (user && sockets.get(key(user)) === ws) sockets.delete(key(user));
    });
  });

  return wss;
}
