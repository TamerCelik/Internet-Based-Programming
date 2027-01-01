import jwt from 'jsonwebtoken';

export const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

export const fail = (status, message) => Object.assign(new Error(message), { status });

export const wrap = (fn) => (req, res, next) =>
  fn(req, res).then((out) => res.json(out ?? { ok: true })).catch(next);

export const intIn = (v, min, max) => {
  if (!Number.isInteger(v) || v < min || v > max) {
    throw fail(400, `Değer ${min}-${max} arasında olmalı`);
  }
  return v;
};

export const text = (v, max = 80) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw fail(400, 'Geçersiz metin');
  return v.trim();
};

export const pinText = (v) => {
  if (!/^\d{4}$/.test(v ?? '')) throw fail(400, 'PIN 4 haneli olmalı');
  return v;
};

export const idParam = (v) => {
  const id = Number(v);
  if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Geçersiz kimlik');
  return id;
};

export const emailText = (v) => {
  const e = text(v, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw fail(400, 'Geçersiz e-posta adresi');
  return e;
};

export function createRateLimiter() {
  const hits = new Map();
  return (name, max) => (req, _res, next) => {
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
}

export function createAuthHelpers({ one, jwtSecret }) {
  const sign = (payload) => jwt.sign(payload, jwtSecret, { expiresIn: '90d' });

  async function verify(token) {
    let u;
    try {
      u = jwt.verify(token, jwtSecret);
    } catch {
      throw fail(401, 'Oturum geçersiz');
    }
    if (u.kind === 'child') {
      const c = await one('SELECT device_epoch FROM children WHERE parent_id=$1', [u.fam]);
      if (!c || c.device_epoch !== u.epoch) throw fail(401, 'Cihaz eşleşmesi kaldırıldı');
    } else if (u.kind === 'contact') {
      if (!(await one('SELECT 1 FROM contacts WHERE id=$1 AND parent_id=$2', [u.cid, u.fam]))) {
        throw fail(401, 'Kişi silinmiş');
      }
    } else if (!(await one('SELECT 1 FROM parents WHERE id=$1', [u.fam]))) {
      throw fail(401, 'Hesap yok');
    }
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

  return { sign, verify, auth };
}
