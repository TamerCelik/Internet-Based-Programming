import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import pg from 'pg';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { DOMAINS, step, makeQuestion } from '../src/engine.js';

test('merdiven: 2 doğru yükseltir, 1 yanlış düşürür, sınırlar 1-5', () => {
  let s = step({ level: 2, correctRun: 0 }, true);
  assert.deepEqual(s, { level: 2, correctRun: 1 });
  s = step(s, true);
  assert.equal(s.level, 3);
  assert.equal(step(s, false).level, 2);
  assert.equal(step({ level: 5, correctRun: 1 }, true).level, 5);
  assert.equal(step({ level: 1, correctRun: 0 }, false).level, 1);
  assert.equal(step({ level: 2, correctRun: 1 }, true, 'fixed').level, 2);
});

test('her alan ve seviyede geçerli, tek cevaplı soru üretilir', () => {
  for (const d of DOMAINS)
    for (let level = 1; level <= 5; level++)
      for (let i = 0; i < 300; i++) {
        const q = makeQuestion(d, level);
        assert.ok(q.answer >= 0 && q.answer < q.options.length, `${d}/${level}`);
        if (d !== 'attention') assert.equal(new Set(q.options).size, q.options.length, `${d}/${level} tekrar`);
        else assert.equal(q.options.filter((o) => o === q.options[q.answer]).length, 1);
      }
});

test('uçtan uca: kayıt, eşleştirme, oyun, PIN, süre, sinyalizasyon', { skip: !process.env.DATABASE_URL }, async (t) => {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  await db.query(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  await db.query('TRUNCATE parents CASCADE');
  const server = createApp({ db, jwtSecret: 'x'.repeat(32), turnSecret: 's', turnHost: 'turn.test' });
  await new Promise((r) => server.listen(0, r));
  const { port } = server.address();
  const clients = [];
  t.after(async () => {
    clients.forEach((c) => c.ws.terminate());
    server.close();
    server.closeAllConnections();
    await db.end();
  });

  const api = async (method, path, body, token) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const account = { email: 'a@x.com', password: 'gizli-sifre', parentName: 'Ayşe', childName: 'Efe', childAge: 6, pin: '4321', consent: true };
  const reg = await api('POST', '/auth/register', account);
  assert.equal(reg.status, 200);
  const parent = reg.body.token;
  assert.equal((await api('POST', '/auth/register', account)).status, 409);
  assert.equal((await api('POST', '/auth/login', { email: 'a@x.com', password: 'yanlis' })).status, 401);

  const contact = (await api('POST', '/contacts', { name: 'Dede', role: 'Büyükbaba', avatar: '👴' }, parent)).body.id;
  const claim = async (body) => {
    const { code } = (await api('POST', '/pairing', body, parent)).body;
    const r = await api('POST', '/pairing/claim', { code });
    assert.equal((await api('POST', '/pairing/claim', { code })).status, 404, 'kod tek kullanımlık');
    return r.body.token;
  };
  const child = await claim({});
  const dede = await claim({ contactId: contact });
  assert.equal((await api('PATCH', '/settings', { pin: '0000' }, child)).status, 403);

  // Oyun: 3 doğru -> +5 dk, 2 doğru -> seviye artar
  let last;
  for (let i = 0; i < 3; i++) {
    await api('POST', '/games/question', { domain: 'attention' }, child);
    const { rows } = await db.query("SELECT pending FROM levels WHERE domain='attention'");
    last = (await api('POST', '/games/answer', { domain: 'attention', choice: rows[0].pending.answer, reactionMs: 900 }, child)).body;
    assert.equal(last.correct, true);
  }
  assert.equal(last.bonus, 5);
  assert.equal(last.level, 3);
  assert.equal((await api('POST', '/games/answer', { domain: 'attention', choice: 0 }, child)).status, 409);
  const state = (await api('GET', '/state', null, child)).body;
  assert.equal(state.remainingSec, 35 * 60);
  assert.equal(state.stats.attention.score, 100);

  // Ekran süresi azalır
  await api('POST', '/screentime/beat', {}, child);
  await db.query("UPDATE children SET last_beat = now() - interval '15 seconds'");
  assert.equal((await api('POST', '/screentime/beat', {}, child)).body.remainingSec, 35 * 60 - 15);

  assert.equal((await api('POST', '/kiosk/exit', { pin: '1111' }, child)).status, 403);
  assert.equal((await api('POST', '/kiosk/exit', { pin: '4321' }, child)).status, 200);
  assert.match((await api('GET', '/ice', null, child)).body.iceServers[1].urls, /^turn:turn\.test/);

  const connect = async (token) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const queue = [];
    const waiting = [];
    ws.on('message', (d) => {
      const m = JSON.parse(d);
      if (m.type === 'refresh') return;
      waiting.length ? waiting.shift()(m) : queue.push(m);
    });
    await new Promise((r) => ws.once('open', r));
    const client = {
      ws,
      send: (m) => ws.send(JSON.stringify(m)),
      next: () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => waiting.push(r))),
    };
    clients.push(client);
    client.send({ token });
    assert.equal((await client.next()).type, 'ready');
    return client;
  };
  const kid = await connect(child);
  kid.send({ type: 'call', to: contact });
  assert.equal((await kid.next()).type, 'busy', 'çevrimdışı kişi -> bekleme modu');
  const grandpa = await connect(dede);
  kid.send({ type: 'call', to: contact });
  assert.deepEqual([(await grandpa.next()).type], ['call']);
  grandpa.send({ type: 'accept' });
  assert.equal((await kid.next()).type, 'accept');

  // Başka aile bu kişiyi arayamaz
  const other = (await api('POST', '/auth/register', { ...account, email: 'b@x.com' })).body.token;
  const { code } = (await api('POST', '/pairing', {}, other)).body;
  const stranger = await connect((await api('POST', '/pairing/claim', { code })).body.token);
  stranger.send({ type: 'call', to: contact });
  kid.send({ type: 'end', to: contact });
  assert.equal((await grandpa.next()).type, 'end', 'yabancı arama iletilmedi');

  await api('POST', '/pairing/unpair', {}, parent);
  assert.equal((await api('GET', '/state', null, child)).status, 401);
  await api('DELETE', '/me', null, parent);
  assert.equal((await db.query('SELECT count(*)::int n FROM attempts')).rows[0].n, 0);
});
