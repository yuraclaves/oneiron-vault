'use strict';
/**
 * Comptes facultatifs : pseudo + mot de passe (bcrypt), session = cookie httpOnly signé (HMAC).
 * Avatars : image carrée déjà recadrée/redimensionnée par le navigateur (≈256 px), contrôlée ici.
 */
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const COOKIE = 'ov_session';
const SESSION_DAYS = 30;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const DUMMY_HASH = bcrypt.hashSync('oneiron-vault-dummy', 10);
const PSEUDO_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.'-]{1,15}$/u;

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function imageMime(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Limiteur simple à fenêtre glissante, en mémoire. */
class RateLimiter {
  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
  }
  prune(key, now) {
    const arr = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (arr.length) this.hits.set(key, arr);
    else this.hits.delete(key);
    return arr;
  }
  blocked(key) {
    const now = Date.now();
    const arr = this.prune(key, now);
    if (arr.length < this.max) return 0;
    return Math.ceil((arr[0] + this.windowMs - now) / 1000);
  }
  hit(key) {
    const now = Date.now();
    const arr = this.prune(key, now);
    arr.push(now);
    this.hits.set(key, arr);
    if (this.hits.size > 5000) for (const k of [...this.hits.keys()].slice(0, 1000)) this.prune(k, now);
  }
  reset(key) {
    this.hits.delete(key);
  }
}

function createAccounts({ store, sessionSecret, secureCookies = false, limits = {}, onUserChange } = {}) {
  const secret = sessionSecret || crypto.randomBytes(32).toString('hex');
  const L = { loginMax: 8, loginWindowMs: 15 * 60 * 1000, ipMax: 30, signupMax: 6, signupWindowMs: 60 * 60 * 1000, ...limits };
  const loginByPseudo = new RateLimiter(L.loginMax, L.loginWindowMs);
  const loginByIp = new RateLimiter(L.ipMax, L.loginWindowMs);
  const signupByIp = new RateLimiter(L.signupMax, L.signupWindowMs);

  const sign = (payload) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  function makeToken(uid) {
    const payload = Buffer.from(JSON.stringify({ uid, exp: Date.now() + SESSION_DAYS * 864e5 })).toString('base64url');
    return `${payload}.${sign(payload)}`;
  }
  function readToken(tok) {
    if (!tok || typeof tok !== 'string') return null;
    const [payload, sig] = tok.split('.');
    if (!payload || !sig) return null;
    const expected = sign(payload);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
      return data.exp > Date.now() && typeof data.uid === 'string' ? data.uid : null;
    } catch {
      return null;
    }
  }
  async function userFromCookieHeader(header) {
    const uid = readToken(parseCookies(header)[COOKIE]);
    if (!uid) return null;
    try {
      return await store.userById(uid);
    } catch (e) {
      console.error('[accounts] lookup', e.message);
      return null;
    }
  }

  const cookieOpts = () => ({ httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/', maxAge: SESSION_DAYS * 864e5 });
  const publicUser = (u) => u && { id: u.id, pseudo: u.pseudo, avatar: u.avatar_url || null };
  const ipOf = (req) => req.ip || req.socket.remoteAddress || '?';

  function checkPseudo(p) {
    const pseudo = String(p || '').trim().replace(/\s+/g, ' ');
    if (!PSEUDO_RE.test(pseudo)) return { error: 'Pseudo : 2 à 16 caractères (lettres, chiffres, espace, - _ . \').' };
    return { pseudo };
  }
  function checkPassword(p) {
    const pw = typeof p === 'string' ? p : '';
    if (pw.length < 6) return 'Mot de passe : 6 caractères minimum.';
    if (Buffer.byteLength(pw) > 72) return 'Mot de passe trop long (72 octets max).';
    return null;
  }

  const router = express.Router();
  const json = express.json({ limit: '8kb' });
  const wrap = (fn) => (req, res) =>
    Promise.resolve(fn(req, res)).catch((e) => {
      console.error('[accounts]', e.message);
      if (!res.headersSent) res.status(500).json({ ok: false, error: 'Erreur du serveur, réessaie.' });
    });
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  async function requireUser(req, res) {
    const u = await userFromCookieHeader(req.headers.cookie);
    if (!u) res.status(401).json({ ok: false, error: 'Tu n\'es pas connecté.' });
    return u;
  }

  router.post('/auth/signup', json, wrap(async (req, res) => {
    const ip = ipOf(req);
    const wait = signupByIp.blocked(ip);
    if (wait) return res.status(429).json({ ok: false, error: `Trop d'inscriptions, réessaie dans ${Math.ceil(wait / 60)} min.` });
    const v = checkPseudo(req.body && req.body.pseudo);
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    const pe = checkPassword(req.body && req.body.password);
    if (pe) return res.status(400).json({ ok: false, error: pe });
    signupByIp.hit(ip);
    const hash = await bcrypt.hash(req.body.password, 10);
    const u = await store.createUser(v.pseudo, hash);
    if (!u || u.error) return res.status(409).json({ ok: false, error: 'Ce pseudo a déjà un compte.' });
    res.cookie(COOKIE, makeToken(u.id), cookieOpts());
    res.status(201).json({ ok: true, user: publicUser(u) });
  }));

  router.post('/auth/login', json, wrap(async (req, res) => {
    const ip = ipOf(req);
    const pseudo = String((req.body && req.body.pseudo) || '').trim().toLowerCase();
    const wait = Math.max(loginByIp.blocked(ip), loginByPseudo.blocked(pseudo));
    if (wait) return res.status(429).json({ ok: false, error: `Trop de tentatives, réessaie dans ${Math.ceil(wait / 60)} min.` });
    const pw = typeof (req.body && req.body.password) === 'string' ? req.body.password : '';
    const u = pseudo && pw ? await store.userByPseudo(pseudo) : null;
    // même coût bcrypt que le compte existe ou non (pas d'énumération par le temps de réponse)
    const ok = (await bcrypt.compare(pw || 'x', u ? u.password_hash : DUMMY_HASH)) && !!u;
    if (!ok) {
      loginByIp.hit(ip);
      loginByPseudo.hit(pseudo);
      return res.status(401).json({ ok: false, error: 'Pseudo ou mot de passe incorrect.' });
    }
    loginByPseudo.reset(pseudo);
    res.cookie(COOKIE, makeToken(u.id), cookieOpts());
    res.json({ ok: true, user: publicUser(u) });
  }));

  router.post('/auth/logout', (req, res) => {
    res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
    res.json({ ok: true });
  });

  router.get('/me', wrap(async (req, res) => {
    const u = await userFromCookieHeader(req.headers.cookie);
    res.json({ ok: true, user: publicUser(u) });
  }));

  router.patch('/me', json, wrap(async (req, res) => {
    const u = await requireUser(req, res);
    if (!u) return;
    const v = checkPseudo(req.body && req.body.pseudo);
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    const nu = await store.updateUser(u.id, { pseudo: v.pseudo });
    if (!nu || nu.error) return res.status(409).json({ ok: false, error: 'Ce pseudo a déjà un compte.' });
    if (onUserChange) onUserChange(publicUser(nu));
    res.json({ ok: true, user: publicUser(nu) });
  }));

  router.put('/me/avatar', express.raw({ type: () => true, limit: MAX_AVATAR_BYTES }), wrap(async (req, res) => {
    const u = await requireUser(req, res);
    if (!u) return;
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const mime = imageMime(buf);
    if (!mime) return res.status(415).json({ ok: false, error: 'Image JPG, PNG ou WEBP uniquement.' });
    await store.setAvatar(u.id, mime, buf);
    const nu = await store.updateUser(u.id, { avatar_url: `/avatar/${u.id}?v=${Date.now().toString(36)}` });
    if (onUserChange) onUserChange(publicUser(nu));
    res.json({ ok: true, user: publicUser(nu) });
  }));

  router.delete('/me', wrap(async (req, res) => {
    const u = await requireUser(req, res);
    if (!u) return;
    await store.deleteUser(u.id);
    res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
    res.json({ ok: true });
  }));

  async function serveAvatar(req, res) {
    const id = String(req.params.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).end();
    try {
      const a = await store.getAvatar(id);
      if (!a) return res.status(404).end();
      res.set('Cache-Control', 'public, max-age=86400');
      res.set('X-Content-Type-Options', 'nosniff');
      res.type(a.mime).send(a.data);
    } catch (e) {
      console.error('[avatar]', e.message);
      res.status(502).end();
    }
  }

  // réponse 413 propre si l'image dépasse la limite
  router.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'Image trop lourde (2 Mo max).' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'Requête invalide.' });
    next(err);
  });

  return { router, serveAvatar, userFromCookieHeader, publicUser, store };
}

module.exports = { createAccounts, parseCookies, imageMime, RateLimiter, COOKIE };
