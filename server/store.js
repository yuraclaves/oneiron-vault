'use strict';
/**
 * Stockage des comptes.
 *  - MemoryStore : utilisé quand SUPABASE_URL / SUPABASE_KEY / APP_DB_SECRET sont absents (dev, tests).
 *  - SupabaseStore : appelle les fonctions RPC `ov_*` du projet Supabase (schéma privé, RLS),
 *    protégées par le secret serveur APP_DB_SECRET (jamais envoyé au navigateur).
 */
const crypto = require('crypto');

class MemoryStore {
  constructor() {
    this.kind = 'memory';
    this.users = new Map(); // id -> user (avec password_hash)
    this.avatars = new Map(); // id -> { mime, data: Buffer, updated_at }
    this.dle = new Map(); // id -> stats Eorzéadle
  }
  pub(u) {
    return u && { id: u.id, pseudo: u.pseudo, avatar_url: u.avatar_url, created_at: u.created_at };
  }
  findByPseudo(pseudo) {
    const low = String(pseudo).toLowerCase();
    for (const u of this.users.values()) if (u.pseudo.toLowerCase() === low) return u;
    return null;
  }
  async createUser(pseudo, hash) {
    if (this.findByPseudo(pseudo)) return { error: 'taken' };
    const u = { id: crypto.randomUUID(), pseudo, password_hash: hash, avatar_url: null, created_at: new Date().toISOString() };
    this.users.set(u.id, u);
    return this.pub(u);
  }
  async userByPseudo(pseudo) {
    const u = this.findByPseudo(pseudo);
    return u ? { ...u } : null;
  }
  async userById(id) {
    return this.pub(this.users.get(id)) || null;
  }
  async updateUser(id, { pseudo, avatar_url }) {
    const u = this.users.get(id);
    if (!u) return null;
    if (pseudo) {
      const other = this.findByPseudo(pseudo);
      if (other && other.id !== id) return { error: 'taken' };
      u.pseudo = pseudo;
    }
    if (avatar_url) u.avatar_url = avatar_url;
    return this.pub(u);
  }
  async setAvatar(id, mime, buf) {
    if (!this.users.has(id)) return false;
    this.avatars.set(id, { mime, data: Buffer.from(buf), updated_at: new Date().toISOString() });
    return true;
  }
  async getAvatar(id) {
    return this.avatars.get(id) || null;
  }
  async deleteUser(id) {
    this.avatars.delete(id);
    this.dle.delete(id);
    return this.users.delete(id);
  }
  async getDleStats(id) {
    const s = this.dle.get(id);
    return s ? JSON.parse(JSON.stringify(s)) : null;
  }
  async putDleStats(id, stats) {
    if (!this.users.has(id)) return false;
    this.dle.set(id, JSON.parse(JSON.stringify(stats)));
    return true;
  }
}

class SupabaseStore {
  constructor({ url, key, secret }) {
    this.kind = 'supabase';
    this.url = url.replace(/\/+$/, '');
    this.key = key;
    this.secret = secret;
  }
  async rpc(fn, args) {
    const res = await fetch(`${this.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: this.key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ p_secret: this.secret, ...args }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Supabase ${fn} → ${res.status}`);
    return text ? JSON.parse(text) : null;
  }
  createUser(pseudo, hash) {
    return this.rpc('ov_user_create', { p_pseudo: pseudo, p_hash: hash });
  }
  userByPseudo(pseudo) {
    return this.rpc('ov_user_by_pseudo', { p_pseudo: pseudo });
  }
  userById(id) {
    return this.rpc('ov_user_by_id', { p_id: id });
  }
  updateUser(id, { pseudo, avatar_url }) {
    return this.rpc('ov_user_update', { p_id: id, p_pseudo: pseudo || null, p_avatar_url: avatar_url || null });
  }
  setAvatar(id, mime, buf) {
    return this.rpc('ov_avatar_set', { p_id: id, p_mime: mime, p_b64: Buffer.from(buf).toString('base64') });
  }
  async getAvatar(id) {
    const a = await this.rpc('ov_avatar_get', { p_id: id });
    return a && { mime: a.mime, data: Buffer.from(a.b64, 'base64'), updated_at: a.updated_at };
  }
  deleteUser(id) {
    return this.rpc('ov_user_delete', { p_id: id });
  }
  getDleStats(id) {
    return this.rpc('ov_dle_get', { p_id: id });
  }
  putDleStats(id, stats) {
    return this.rpc('ov_dle_put', { p_id: id, p_data: stats });
  }
}

function storeFromEnv(env = process.env) {
  if (env.SUPABASE_URL && env.SUPABASE_KEY && env.APP_DB_SECRET) {
    return new SupabaseStore({ url: env.SUPABASE_URL, key: env.SUPABASE_KEY, secret: env.APP_DB_SECRET });
  }
  return new MemoryStore();
}

module.exports = { MemoryStore, SupabaseStore, storeFromEnv };
