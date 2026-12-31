import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { WebSocketServer } from 'ws';
import { DOMAINS, startLevel, step, makeQuestion } from './engine.js';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const fail = (status, message) => Object.assign(new Error(message), { status });
const wrap = (fn) => (req, res, next) => fn(req, res).then((out) => res.json(out ?? { ok: true })).catch(next);
const intIn = (v, min, max) => {
  if (!Number.isInteger(v) || v < min || v > max) throw fail(400, `Değer ${min}-${max} arasında olmalı`);
  return v;
};
const text = (v, max = 80) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw fail(400, 'Geçersiz metin');
  return v.trim();
};
const pinText = (v) => {
  if (!/^\d{4}$/.test(v ?? '')) throw fail(400, 'PIN 4 haneli olmalı');
  return v;
};
const idParam = (v) => {
  const id = Number(v);
  if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Geçersiz kimlik');
  return id;
};
const emailText = (v) => {
  const e = text(v, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw fail(400, 'Geçersiz e-posta adresi');
  return e;
};

export function createApp({ db, jwtSecret, turnSecret, turnHost }) {
  const app = express();
  app.set('trust proxy', 'loopback, uniquelocal'); // HTTPS ters vekil arkasında doğru istemci IP'si
  app.use(express.json({ limit: '100kb' }));
  const largeJson = express.json({ limit: '3mb' });
  const one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const sockets = new Map(); // "family:kind:id" -> ws
  const key = (u) => `${u.fam}:${u.kind}:${u.cid ?? 0}`;
  const sign = (payload) => jwt.sign(payload, jwtSecret, { expiresIn: '90d' });

  // Basit hız sınırı (PIN, şifre ve kod denemelerine karşı)
  const hits = new Map();
  const limit = (name, max) => (req, _res, next) => {
    const k = `${name}:${req.ip}`;
    const now = Date.now();
    if (hits.size > 1000) {
      for (const [hk, times] of hits) {
        const alive = times.filter((t) => now - t < 60_000);
        if (alive.length) hits.set(hk, alive);
        else hits.delete(hk);
      }
    }
    const recent = (hits.get(k) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= max) return next(fail(429, 'Çok fazla deneme, bir dakika bekleyin'));
    hits.set(k, [...recent, now]);
    next();
  };

  async function verify(token) {
    let u;
    try { u = jwt.verify(token, jwtSecret); } catch { throw fail(401, 'Oturum geçersiz'); }
    if (u.kind === 'child') {
      const c = await one('SELECT device_epoch FROM children WHERE parent_id=$1', [u.fam]);
      if (!c || c.device_epoch !== u.epoch) throw fail(401, 'Cihaz eşleşmesi kaldırıldı');
    } else if (u.kind === 'contact') {
      if (!(await one('SELECT 1 FROM contacts WHERE id=$1 AND parent_id=$2', [u.cid, u.fam]))) throw fail(401, 'Kişi silinmiş');
    } else if (!(await one('SELECT 1 FROM parents WHERE id=$1', [u.fam]))) throw fail(401, 'Hesap yok');
    return u;
  }
  const auth = (...kinds) => (req, _res, next) =>
    verify((req.headers.authorization ?? '').replace('Bearer ', ''))
      .then((u) => {
        if (!kinds.includes(u.kind)) throw fail(403, 'Yetkiniz yok');
        req.user = u;
        next();
      })
      .catch(next);

  const notify = (fam) => {
    for (const [k, ws] of sockets) {
      if (k.startsWith(`${fam}:`) && ws.readyState === 1) ws.send(JSON.stringify({ type: 'refresh' }));
    }
  };

  async function childRow(fam) {
    const day = today();
    // Gün değiştiyse süre yenilenir
    await db.query(
      `UPDATE children c SET remaining_sec = p.daily_limit*60, usage_day=$2 FROM parents p
       WHERE c.parent_id=$1 AND p.id=$1 AND c.usage_day <> $2`, [fam, day]);
    return one('SELECT * FROM children WHERE parent_id=$1', [fam]);
  }

  async function state(u) {
    const p = await one('SELECT name,daily_limit,bonus_minutes,remote_lock FROM parents WHERE id=$1', [u.fam]);
    const c = await childRow(u.fam);
    const contacts = (await db.query('SELECT id,name,role,avatar,photo,busy,is_self FROM contacts WHERE parent_id=$1 ORDER BY id', [u.fam])).rows;
    const levels = (await db.query('SELECT domain,level FROM levels WHERE parent_id=$1', [u.fam])).rows;
    const stats = (await db.query(
      `SELECT domain, round(100.0*avg(correct::int))::int AS score, round(avg(reaction_ms))::int AS ms, count(*)::int AS n
       FROM (SELECT *, row_number() OVER (PARTITION BY domain ORDER BY id DESC) rn FROM attempts WHERE parent_id=$1) a
       WHERE rn<=20 GROUP BY domain`, [u.fam])).rows;
    return {
      parentName: p.name,
      childName: c.name,
      childAge: c.age,
      dailyLimit: p.daily_limit,
      bonusMinutes: p.bonus_minutes,
      remoteLock: p.remote_lock,
      remainingSec: c.remaining_sec,
      streak: c.streak,
      studyGroup: c.study_group,
      contacts,
      levels: Object.fromEntries(levels.map((l) => [l.domain, l.level])),
      stats: Object.fromEntries(stats.map((s) => [s.domain, s])),
    };
  }

  // ---- Hesap ----
  app.post('/auth/register', limit('reg', 10), wrap(async ({ body }) => {
    const email = emailText(body.email);
    if (typeof body.password !== 'string' || body.password.length < 8) throw fail(400, 'Şifre en az 8 karakter olmalı');
    if (body.consent !== true) throw fail(400, 'KVKK onayı gerekli');
    const age = intIn(body.childAge, 4, 10);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const p = (await client.query(
        'INSERT INTO parents(email,pass_hash,name,pin_hash) VALUES($1,$2,$3,$4) RETURNING id',
        [email, await bcrypt.hash(body.password, 10), text(body.parentName), await bcrypt.hash(pinText(body.pin), 10)])).rows[0];
      await client.query('INSERT INTO children(parent_id,name,age,remaining_sec,usage_day) VALUES($1,$2,$3,1800,$4)',
        [p.id, text(body.childName), age, today()]);
      for (const d of DOMAINS) await client.query('INSERT INTO levels(parent_id,domain,level) VALUES($1,$2,$3)', [p.id, d, startLevel(age)]);
      await client.query('COMMIT');
      return { token: sign({ kind: 'parent', fam: p.id }) };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e.code === '23505' ? fail(409, 'Bu e-posta zaten kayıtlı') : e;
    } finally {
      client.release();
    }
  }));

  app.post('/auth/login', limit('login', 10), wrap(async ({ body }) => {
    const p = await one('SELECT id,pass_hash FROM parents WHERE email=$1', [String(body.email ?? '').trim().toLowerCase()]);
    if (!p || !(await bcrypt.compare(String(body.password ?? ''), p.pass_hash))) throw fail(401, 'E-posta veya şifre hatalı');
    return { token: sign({ kind: 'parent', fam: p.id }) };
  }));

  // KVKK: hesabı ve tüm verileri sil
  app.delete('/me', auth('parent'), wrap(async ({ user }) => {
    await db.query('DELETE FROM parents WHERE id=$1', [user.fam]);
  }));

  app.get('/state', auth('parent', 'child', 'contact'), wrap(async ({ user }) => state(user)));

  app.patch('/settings', auth('parent'), wrap(async ({ user, body }) => {
    const set = (col, v, table = 'parents', idCol = 'id') => db.query(`UPDATE ${table} SET ${col}=$1 WHERE ${idCol}=$2`, [v, user.fam]);
    if (body.dailyLimit !== undefined) {
      const m = intIn(body.dailyLimit, 10, 120);
      await set('daily_limit', m);
      await db.query('UPDATE children SET remaining_sec=LEAST(remaining_sec,$1) WHERE parent_id=$2', [m * 60, user.fam]);
    }
    if (body.bonusMinutes !== undefined) await set('bonus_minutes', intIn(body.bonusMinutes, 1, 30));
    if (body.remoteLock !== undefined) await set('remote_lock', body.remoteLock === true);
    if (body.pin !== undefined) await set('pin_hash', await bcrypt.hash(pinText(body.pin), 10));
    if (body.studyGroup !== undefined) {
      if (!['adaptive', 'fixed'].includes(body.studyGroup)) throw fail(400, 'Geçersiz grup');
      await set('study_group', body.studyGroup, 'children', 'parent_id');
    }
    if (body.remaining === 'reset') await db.query('UPDATE children c SET remaining_sec=p.daily_limit*60 FROM parents p WHERE p.id=$1 AND c.parent_id=$1', [user.fam]);
    if (body.remaining === 'zero') await set('remaining_sec', 0, 'children', 'parent_id');
    notify(user.fam);
  }));

  // ---- Onaylı kişiler ----
  app.post('/contacts', auth('parent'), largeJson, wrap(async ({ user, body }) => {
    if (body.photo && !/^data:image\/(jpeg|png);base64,/.test(body.photo)) throw fail(400, 'Geçersiz fotoğraf');
    const c = await one('INSERT INTO contacts(parent_id,name,role,avatar,photo,is_self) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
      [user.fam, text(body.name, 30), text(body.role, 40), text(body.avatar ?? '🧑', 8), body.photo ?? null, body.isSelf === true]);
    notify(user.fam);
    return c;
  }));
  app.patch('/contacts/:id', auth('parent', 'contact'), wrap(async ({ user, params, body }) => {
    const id = idParam(params.id);
    if (user.kind === 'contact' && user.cid !== id) throw fail(403, 'Yetkiniz yok');
    const r = await db.query('UPDATE contacts SET busy=$1 WHERE id=$2 AND parent_id=$3', [body.busy === true, id, user.fam]);
    if (!r.rowCount) throw fail(404, 'Kişi yok');
    notify(user.fam);
  }));
  app.delete('/contacts/:id', auth('parent'), wrap(async ({ user, params }) => {
    const id = idParam(params.id);
    const r = await db.query('DELETE FROM contacts WHERE id=$1 AND parent_id=$2', [id, user.fam]);
    if (!r.rowCount) throw fail(404, 'Kişi yok');
    sockets.get(key({ fam: user.fam, kind: 'contact', cid: id }))?.close();
    notify(user.fam);
  }));

  // ---- QR eşleştirme: tek kullanımlık, 10 dakikalık kod ----
  app.post('/pairing', auth('parent'), wrap(async ({ user, body }) => {
    const contactId = body.contactId === undefined || body.contactId === null ? null : idParam(body.contactId);
    if (contactId) {
      const c = await one('SELECT is_self FROM contacts WHERE id=$1 AND parent_id=$2', [contactId, user.fam]);
      if (!c) throw fail(404, 'Kişi yok');
      if (c.is_self) throw fail(400, 'Ebeveynin kendi kişisi için davet QR üretilemez');
    }
    const code = `KC-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    await db.query("INSERT INTO pairing_codes VALUES($1,$2,$3, now() + interval '10 minutes')", [code, user.fam, contactId]);
    return { code };
  }));
  app.post('/pairing/claim', limit('pair', 10), wrap(async ({ body }) => {
    const r = await one('DELETE FROM pairing_codes WHERE code=$1 AND expires_at>now() RETURNING *', [String(body.code ?? '').trim().toUpperCase()]);
    if (!r) throw fail(404, 'Kod geçersiz veya süresi dolmuş');
    if (r.contact_id) return { kind: 'contact', contactId: r.contact_id, token: sign({ kind: 'contact', fam: r.parent_id, cid: r.contact_id }) };
    const c = await one('SELECT device_epoch FROM children WHERE parent_id=$1', [r.parent_id]);
    return { kind: 'child', token: sign({ kind: 'child', fam: r.parent_id, epoch: c.device_epoch }) };
  }));
  app.post('/pairing/unpair', auth('parent'), wrap(async ({ user }) => {
    await db.query('UPDATE children SET device_epoch=device_epoch+1 WHERE parent_id=$1', [user.fam]);
    sockets.get(key({ fam: user.fam, kind: 'child' }))?.close();
  }));

  // ---- Kiosk ----
  app.post('/kiosk/exit', auth('child'), limit('pin', 5), wrap(async ({ user, body }) => {
    const p = await one('SELECT pin_hash,remote_lock FROM parents WHERE id=$1', [user.fam]);
    if (p.remote_lock && !(await bcrypt.compare(String(body.pin ?? ''), p.pin_hash))) throw fail(403, 'Hatalı Ebeveyn PIN Şifresi!');
  }));

  // Ekran süresi sunucuda tutulur; cihaz saatini değiştirmek işe yaramaz
  app.post('/screentime/beat', auth('child'), wrap(async ({ user, body }) => {
    await childRow(user.fam);
    // Aile görüşmesi süreden düşülmez
    if (body?.paused === true) {
      return one('UPDATE children SET last_beat=NULL WHERE parent_id=$1 RETURNING remaining_sec AS "remainingSec"', [user.fam]);
    }
    return one(
      `UPDATE children SET remaining_sec = GREATEST(0, remaining_sec -
         CASE WHEN last_beat IS NULL OR now()-last_beat > interval '30 seconds' THEN 0
              ELSE round(EXTRACT(EPOCH FROM now()-last_beat))::int END),
       last_beat=now() WHERE parent_id=$1 RETURNING remaining_sec AS "remainingSec"`, [user.fam]);
  }));

  // ---- Oyunlar: cevap anahtarı sunucuda kalır ----
  app.post('/games/question', auth('child'), wrap(async ({ user, body }) => {
    if (!DOMAINS.includes(body.domain)) throw fail(400, 'Geçersiz alan');
    const l = await one('SELECT level FROM levels WHERE parent_id=$1 AND domain=$2', [user.fam, body.domain]);
    const { answer, ...q } = makeQuestion(body.domain, l.level);
    await db.query('UPDATE levels SET pending=$1 WHERE parent_id=$2 AND domain=$3', [{ answer }, user.fam, body.domain]);
    return { ...q, level: l.level };
  }));
  app.post('/games/answer', auth('child'), wrap(async ({ user, body }) => {
    const domain = body.domain;
    if (!DOMAINS.includes(domain)) throw fail(400, 'Geçersiz alan');
    const choice = intIn(body.choice, 0, 15);
    const ms = Math.min(120_000, Math.max(0, Math.round(Number(body.reactionMs) || 0)));
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      // Soruyu tek seferde tüket: aynı soru iki kez puan getirmesin
      const l = (await client.query(
        `UPDATE levels l SET pending=NULL FROM (SELECT * FROM levels WHERE parent_id=$1 AND domain=$2 FOR UPDATE) old
         WHERE l.parent_id=$1 AND l.domain=$2 AND old.pending IS NOT NULL
         RETURNING old.level, old.correct_run, old.pending`, [user.fam, domain])).rows[0];
      if (!l) throw fail(409, 'Aktif soru yok');
      const correct = l.pending.answer === choice;
      const day = today();
      await client.query(
        `UPDATE children c SET remaining_sec = p.daily_limit*60, usage_day=$2 FROM parents p
         WHERE c.parent_id=$1 AND p.id=$1 AND c.usage_day <> $2`, [user.fam, day]);
      const c = (await client.query('SELECT study_group, streak FROM children WHERE parent_id=$1 FOR UPDATE', [user.fam])).rows[0];
      const next = step({ level: l.level, correctRun: l.correct_run }, correct, c.study_group);
      await client.query('UPDATE levels SET level=$1,correct_run=$2 WHERE parent_id=$3 AND domain=$4', [next.level, next.correctRun, user.fam, domain]);
      await client.query('INSERT INTO attempts(parent_id,domain,level,correct,reaction_ms) VALUES($1,$2,$3,$4,$5)', [user.fam, domain, l.level, correct, ms]);
      let streak = c.streak + (correct ? 1 : 0);
      let bonus = 0;
      if (streak >= 3) {
        streak = 0;
        bonus = (await client.query('SELECT bonus_minutes FROM parents WHERE id=$1', [user.fam])).rows[0].bonus_minutes;
      }
      await client.query('UPDATE children SET streak=$1, remaining_sec=remaining_sec+$2 WHERE parent_id=$3', [streak, bonus * 60, user.fam]);
      await client.query('COMMIT');
      notify(user.fam);
      return { correct, answer: l.pending.answer, level: next.level, streak, bonus };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }));

  // ---- Sesli not ----
  app.post('/voice-notes', auth('child'), largeJson, wrap(async ({ user, body }) => {
    const contactId = idParam(body.contactId);
    if (typeof body.audio !== 'string' || !body.audio.startsWith('data:audio/') || body.audio.length > 2_000_000) throw fail(400, 'Geçersiz ses');
    if (!(await one('SELECT 1 FROM contacts WHERE id=$1 AND parent_id=$2', [contactId, user.fam]))) throw fail(404, 'Kişi yok');
    await db.query('INSERT INTO voice_notes(parent_id,contact_id,audio) VALUES($1,$2,$3)', [user.fam, contactId, body.audio]);
    notify(user.fam);
  }));
  app.get('/voice-notes', auth('parent', 'contact'), wrap(async ({ user }) =>
    (await db.query(
      `SELECT id,contact_id,audio,created_at FROM voice_notes WHERE parent_id=$1 AND ($2::int IS NULL OR contact_id=$2) ORDER BY id DESC LIMIT 20`,
      [user.fam, user.kind === 'contact' ? user.cid : null])).rows));
  app.delete('/voice-notes/:id', auth('parent', 'contact'), wrap(async ({ user, params }) => {
    const r = await db.query('DELETE FROM voice_notes WHERE id=$1 AND parent_id=$2 AND ($3::int IS NULL OR contact_id=$3)',
      [idParam(params.id), user.fam, user.kind === 'contact' ? user.cid : null]);
    if (!r.rowCount) throw fail(404, 'Sesli not yok');
  }));

  // ---- Pilot ölçümleri ----
  app.post('/metrics/call', auth('child'), wrap(async ({ user, body }) => {
    await db.query('INSERT INTO call_metrics(parent_id,initiate_ms,setup_ms) VALUES($1,$2,$3)',
      [user.fam, intIn(body.initiateMs, 0, 3_600_000), intIn(body.setupMs, 0, 120_000)]);
  }));
  app.get('/metrics/export', auth('parent'), wrap(async ({ user }) => ({
    attempts: (await db.query('SELECT domain,level,correct,reaction_ms,created_at FROM attempts WHERE parent_id=$1 ORDER BY id', [user.fam])).rows,
    calls: (await db.query('SELECT initiate_ms,setup_ms,created_at FROM call_metrics WHERE parent_id=$1 ORDER BY id', [user.fam])).rows,
  })));

  // ---- STUN/TURN: kısa ömürlü kimlik bilgisi (coturn use-auth-secret) ----
  app.get('/ice', auth('parent', 'child', 'contact'), wrap(async ({ user }) => {
    const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
    if (turnHost && turnSecret) {
      const username = `${Math.floor(Date.now() / 1000) + 3600}:${user.fam}`;
      const credential = crypto.createHmac('sha1', turnSecret).update(username).digest('base64');
      iceServers.push({ urls: `turn:${turnHost}:3478`, username, credential });
    }
    return { iceServers };
  }));

  app.use((err, _req, res, _next) => {
    if (!err.status) console.error(err);
    res.status(err.status ?? 500).json({ error: err.status ? err.message : 'Sunucu hatası' });
  });

  // ---- WebSocket sinyalizasyon ----
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 128 * 1024 });
  const SIGNALS = ['call', 'accept', 'reject', 'offer', 'answer', 'ice', 'end'];
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref?.();
  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws) => {
    let user;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    const authTimer = setTimeout(() => { if (!user) ws.close(4002); }, 10_000);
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
        // Yalnızca çocuk <-> aynı ailenin onaylı kişisi
        let target;
        let contactId;
        if (user.kind === 'child') {
          contactId = m.to;
          const c = await one('SELECT busy,is_self FROM contacts WHERE id=$1 AND parent_id=$2', [contactId, user.fam]);
          if (!c) return;
          target = sockets.get(c.is_self ? key({ fam: user.fam, kind: 'parent' }) : key({ fam: user.fam, kind: 'contact', cid: contactId }));
          if (m.type === 'call' && (c.busy || !target || target.readyState !== 1)) {
            return ws.readyState === 1 && ws.send(JSON.stringify({ type: 'busy', from: contactId }));
          }
        } else {
          if (user.kind === 'contact') contactId = user.cid;
          else {
            const self = await one('SELECT id FROM contacts WHERE id=$1 AND parent_id=$2 AND is_self', [m.to, user.fam]);
            if (!self) return;
            contactId = self.id;
          }
          if (m.type === 'call') return; // aramayı çocuk başlatır
          target = sockets.get(key({ fam: user.fam, kind: 'child' }));
        }
        if (target?.readyState === 1) target.send(JSON.stringify({ type: m.type, from: contactId, data: m.data }));
      } catch {
        ws.close(4001);
      }
    });
    ws.on('close', () => {
      clearTimeout(authTimer);
      if (user && sockets.get(key(user)) === ws) sockets.delete(key(user));
    });
  });
  return server;
}
