/* Eorzéadle — devine le perso FFXIV (façon LoLdle). Jeu solo, sans room.
   La cible n'est jamais envoyée au navigateur : le serveur compare chaque essai. */
import { esc } from './util.js';

const LS_DAILY = 'ov.dle.daily';
const LS_FREE = 'ov.dle.free';
const LS_STATS = 'ov.dle.stats';
const HINT_AFTER = 5;
const EXP_LABEL = { ARR: 'A Realm Reborn', HW: 'Heavensward', SB: 'Stormblood', ShB: 'Shadowbringers', EW: 'Endwalker', DT: 'Dawntrail' };
const EMOJI = { ok: '🟩', part: '🟧', no: '🟥' };

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export function norm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’\-\s]+/g, ' ').trim().toLowerCase();
}

/** Suggestions d'autocomplétion : début du nom, puis début d'un mot du nom ou d'un alias. */
export function suggest(characters, query, exclude = [], max = 8) {
  const q = norm(query);
  if (!q) return [];
  const out = [];
  for (const c of characters) {
    if (exclude.includes(c.id)) continue;
    const names = [c.name, ...(c.aliases || [])].map(norm);
    let score = -1;
    if (names[0].startsWith(q)) score = 0;
    else if (names.some((n) => n.startsWith(q))) score = 1;
    else if (names.some((n) => n.split(' ').some((w) => w.startsWith(q)))) score = 2;
    if (score >= 0) out.push({ c, score });
  }
  out.sort((a, b) => a.score - b.score || a.c.name.localeCompare(b.c.name, 'fr'));
  return out.slice(0, max).map((x) => x.c);
}

function dayNum(date) {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}
function applyWinLocal(stats, date, tries) {
  const s = { wins: 0, streak: 0, best: 0, last: null, dist: {}, ...(stats || {}) };
  if (s.last === date) return s;
  s.streak = s.last && dayNum(date) - dayNum(s.last) === 1 ? s.streak + 1 : 1;
  s.best = Math.max(s.best || 0, s.streak);
  s.wins += 1;
  s.last = date;
  return s;
}
function liveStreak(s, date) {
  return s && s.last && dayNum(date) - dayNum(s.last) <= 1 ? s.streak : 0;
}
function untilParisMidnight() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const left = 24 * 60 - ((Number(p.hour) % 24) * 60 + Number(p.minute));
  const h = Math.floor(left / 60), m = left % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}
function frDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function createDle({ api, toast, copy, render, getUser }) {
  const D = {
    mode: 'daily',
    meta: null,
    loading: false,
    daily: { date: null, ids: [], rows: [], won: false, hint: null },
    free: { token: null, ids: [], rows: [], won: false, hint: null, answer: null },
    query: '',
    sugs: [],
    sel: 0,
    hintOpen: false,
    fresh: null, // id de la ligne qui vient d'arriver (animation)
    justWon: false,
    stats: null,
    busy: false,
  };
  const cur = () => D[D.mode];
  let timer = null;

  async function enter() {
    if (!timer) timer = setInterval(() => { if (D.daily.won && document.querySelector('.dle')) render(); }, 30000);
    if (D.meta) { render(); return; }
    D.loading = true;
    render();
    const m = await api('GET', '/api/dle/meta');
    if (!m.ok) { D.loading = false; toast(m.error || 'Impossible de charger le jeu.', true); render(); return; }
    D.meta = m;
    const known = new Set((m.characters || []).map((c) => c.id));
    const sd = read(LS_DAILY);
    D.daily.date = m.date;
    D.daily.ids = sd && sd.date === m.date && Array.isArray(sd.ids) ? sd.ids.filter((id) => known.has(id)) : [];
    const sf = read(LS_FREE);
    if (sf && sf.token) { D.free.token = sf.token; D.free.ids = Array.isArray(sf.ids) ? sf.ids.filter((id) => known.has(id)) : []; }
    await Promise.all([sync('daily'), D.free.token && D.free.ids.length ? sync('free') : null, refreshStats()]);
    D.loading = false;
    render();
  }

  async function refreshStats() {
    if (getUser()) {
      const r = await api('GET', '/api/dle/stats');
      D.stats = r.ok ? r.stats : null;
    } else {
      const s = read(LS_STATS);
      D.stats = s ? { ...s, streak: liveStreak(s, D.meta ? D.meta.date : s.last) } : null;
    }
  }

  function save(mode) {
    if (mode === 'daily') write(LS_DAILY, { date: D.daily.date, ids: D.daily.ids });
    else write(LS_FREE, { token: D.free.token, ids: D.free.ids });
  }

  /** Envoie la liste d'essais au serveur et récupère les lignes comparées. */
  async function sync(mode, newId = null) {
    const st = D[mode];
    const ids = newId ? [...st.ids, newId] : st.ids;
    if (!ids.length) { st.rows = []; st.won = false; st.hint = null; return true; }
    const body = mode === 'daily' ? { mode, date: st.date, ids } : { mode, token: st.token, ids };
    const r = await api('POST', '/api/dle/guess', body);
    if (r.expired) {
      D.meta.date = r.date;
      D.meta.number = dayNum(r.date) - dayNum('2026-12-01') + 1;
      Object.assign(D.daily, { date: r.date, ids: [], rows: [], won: false, hint: null });
      save('daily');
      toast('Nouveau jour, nouveau perso !');
      return false;
    }
    if (!r.ok) { toast(r.error || 'Erreur', true); if (mode === 'free') Object.assign(D.free, { token: null, ids: [], rows: [] }); return false; }
    st.ids = r.rows.map((x) => x.id);
    st.rows = r.rows;
    st.hint = r.hint || null;
    const wasWon = st.won;
    st.won = r.won;
    if (mode === 'free') st.answer = r.answer || null;
    save(mode);
    if (newId && r.won && !wasWon) {
      D.justWon = true;
      if (mode === 'daily') {
        if (r.stats) D.stats = r.stats;
        else if (!getUser()) {
          const s = applyWinLocal(read(LS_STATS), st.date, r.rows.length);
          write(LS_STATS, s);
          D.stats = { ...s };
        }
      }
    }
    return true;
  }

  async function newFree() {
    const r = await api('POST', '/api/dle/free', { token: D.free.token });
    if (!r.ok) { toast(r.error || 'Erreur', true); return; }
    Object.assign(D.free, { token: r.token, ids: [], rows: [], won: false, hint: null, answer: null });
    D.hintOpen = false;
    save('free');
  }

  function clearInput() {
    D.query = ''; D.sugs = []; D.sel = 0;
    const i = document.getElementById('dle-input');
    if (i) i.value = '';
  }

  async function guess(id) {
    if (D.busy || cur().won) return;
    if (cur().ids.includes(id)) { toast('Déjà proposé !', true); return; }
    D.busy = true;
    clearInput();
    D.fresh = id;
    await sync(D.mode, id);
    D.busy = false;
    render();
  }

  function shareText() {
    const st = cur();
    const n = st.rows.length;
    const title = D.mode === 'daily' ? `Eorzéadle #${D.meta.number}` : 'Eorzéadle (partie libre)';
    const keys = D.meta.categories.map((c) => c.key);
    const lines = st.rows.map((r) => keys.map((k) => EMOJI[r.cells[k].s]).join(''));
    const shown = lines.length > 10 ? [...lines.slice(0, 9), `… +${lines.length - 10}`, lines[lines.length - 1]] : lines;
    return `${title} : trouvé en ${n} essai${n > 1 ? 's' : ''}\n${shown.join('\n')}\n${location.origin}/eorzeadle`;
  }

  // ------------------------------------------------------------------ vues
  const MARK = { ok: '✓', part: '≈', no: '✗' };
  const MARK_LAB = { ok: 'juste', part: 'en partie', no: 'faux' };
  function cell(c, k) {
    let v = Array.isArray(c.v) ? c.v.map(esc).join('<br>') : esc(c.v);
    let extra = '';
    if (k === 'apparition') {
      const full = EXP_LABEL[c.v] || c.v;
      v = `<b>${esc(c.v)}</b><small>${esc(full)}</small>`;
      if (c.dir) extra = `<i class="dle-arrow ${c.dir}" aria-label="${c.dir === 'up' ? 'plus récent' : 'plus ancien'}">${c.dir === 'up' ? '↑' : '↓'}</i>`;
    }
    return `<span class="dle-cell s-${c.s}" role="cell"><i class="dle-mark" aria-label="${MARK_LAB[c.s]}">${MARK[c.s]}</i>${extra}<span class="dle-v">${v}</span></span>`;
  }

  function board() {
    const st = cur();
    const cats = D.meta.categories;
    const head = `<div class="dle-row dle-hrow" role="row"><span class="dle-hc" role="columnheader">Perso</span>${cats.map((c) =>
      `<span class="dle-hc" role="columnheader" tabindex="0" data-tip="${esc(c.tip)}">${esc(c.label)}<i class="q">?</i></span>`).join('')}</div>`;
    const rows = [...st.rows].reverse().map((r, i) => {
      const isNew = r.id === D.fresh && i === 0;
      const win = st.won && i === 0;
      return `<div class="dle-row ${isNew ? 'is-new' : ''} ${win ? 'is-win' : ''}" role="row">
        <span class="dle-cell dle-name" role="cell">${esc(r.name)}</span>
        ${cats.map((c) => cell(r.cells[c.key], c.key)).join('')}
      </div>`;
    }).join('');
    return `<p class="dle-swipe">Fais glisser le tableau pour voir toutes les cases</p><div class="dle-scroll"><div class="dle-grid" role="table" aria-label="Tes essais">${head}${rows}</div></div>`;
  }

  function winPanel() {
    const st = cur();
    const n = st.rows.length;
    const name = st.rows[n - 1].name;
    const s = D.stats;
    const stats = D.mode === 'daily'
      ? `<div class="dle-stats">
          <span><b>${s ? liveStreak(s, D.meta.date) : 1}</b><small>série</small></span>
          <span><b>${s ? s.best : 1}</b><small>record</small></span>
          <span><b>${s ? s.wins : 1}</b><small>victoires</small></span>
        </div>
        <p class="hint">Prochain perso dans <b>${untilParisMidnight()}</b> (minuit, heure de Paris).${getUser() ? '' : ' Connecte-toi pour garder ta série sur ton compte.'}</p>`
      : '';
    return `<section class="panel dle-win ${D.justWon ? 'is-pop' : ''}">
      <h2 class="panel-title">Bravo !</h2>
      <div class="dle-win-head"><span class="dle-win-emblem" aria-hidden="true"></span>
        <div><b class="dle-win-name">${esc(name)}</b><small>trouvé en ${n} essai${n > 1 ? 's' : ''}</small></div></div>
      ${stats}
      <div class="btns">
        <button class="btn primary" data-act="dle-share">Copier le résultat</button>
        ${D.mode === 'free' ? '<button class="btn" data-act="dle-new">Nouveau perso</button>' : '<button class="btn" data-act="dle-mode" data-mode="free">Partie libre</button>'}
      </div>
    </section>`;
  }

  function view() {
    if (!D.meta) return `<div class="dle"><section class="panel"><h2 class="panel-title">Eorzéadle</h2><p class="hint">${D.loading ? 'Chargement…' : 'Indisponible pour le moment.'}</p></section></div>`;
    const st = cur();
    const daily = D.mode === 'daily';
    const sub = daily ? `#${D.meta.number} · ${frDate(D.meta.date)}` : 'perso au hasard';
    const canHint = !st.won && st.hint;
    const left = HINT_AFTER - st.rows.length;
    const sugs = D.sugs.length
      ? `<ul class="dle-sugs" role="listbox">${D.sugs.map((c, i) => `<li><button type="button" class="${i === D.sel ? 'is-sel' : ''}" role="option" data-act="dle-pick" data-id="${esc(c.id)}">${esc(c.name)}${c.aliases && c.aliases[0] && norm(c.aliases[0]) !== norm(c.name) ? `<small>${esc(c.aliases[0])}</small>` : ''}</button></li>`).join('')}</ul>`
      : D.query && !D.busy ? '<ul class="dle-sugs"><li class="none">Aucun perso trouvé</li></ul>' : '';
    const html = `<div class="dle">
      <section class="panel dle-top">
        <h2 class="panel-title">Eorzéadle <small>${esc(sub)}</small></h2>
        <div class="dle-bar">
          <div class="seg" role="tablist">
            <button type="button" class="${daily ? 'is-on' : ''}" data-act="dle-mode" data-mode="daily">Du jour</button>
            <button type="button" class="${!daily ? 'is-on' : ''}" data-act="dle-mode" data-mode="free">Partie libre</button>
          </div>
          <p class="dle-lead">Devine le perso de FFXIV. Chaque essai colore les cases : <span class="lg s-ok"><i class="dle-mark" aria-hidden="true">✓</i>juste</span> <span class="lg s-part"><i class="dle-mark" aria-hidden="true">≈</i>en partie</span> <span class="lg s-no"><i class="dle-mark" aria-hidden="true">✗</i>faux</span></p>
        </div>
        ${st.won ? '' : `<form data-form="dle-guess" class="dle-form" autocomplete="off">
          <div class="dle-input-wrap">
            <input id="dle-input" type="text" maxlength="40" placeholder="Tape un nom… (ex. Alphinaud)" aria-label="Nom du perso" autocomplete="off" spellcheck="false" ${D.busy ? 'disabled' : ''}>
            ${sugs}
          </div>
          <button class="btn primary" ${D.busy ? 'disabled' : ''}>Valider</button>
        </form>
        <div class="dle-hintrow">
          ${canHint
            ? D.hintOpen
              ? `<span class="dle-hint">Indice : son nom commence par <b>${esc(st.hint.letter)}</b> (${st.hint.length} caractères).</span>`
              : '<button class="btn sm ghost" data-act="dle-hint">Voir un indice</button>'
            : `<span class="hint">${st.rows.length ? `${st.rows.length} essai${st.rows.length > 1 ? 's' : ''}` : 'Essais illimités'}${left > 0 ? ` · indice dispo dans ${left} essai${left > 1 ? 's' : ''}` : ''}</span>`}
          ${!daily && !st.won && st.rows.length ? '<button class="link" data-act="dle-giveup">Abandonner</button>' : ''}
        </div>`}
      </section>
      ${st.won ? winPanel() : ''}
      ${st.rows.length ? `<section class="panel dle-board-panel">${board()}</section>` : ''}
    </div>`;
    D.fresh = null;
    D.justWon = false;
    return html;
  }

  // ------------------------------------------------------------------ événements
  async function act(name, el) {
    const d = el.dataset;
    switch (name) {
      case 'dle-mode':
        if (D.mode === d.mode) return;
        D.mode = d.mode; D.hintOpen = false; clearInput();
        if (D.mode === 'free' && (!D.free.token || D.free.won)) await newFree();
        render(); return;
      case 'dle-pick': return guess(d.id);
      case 'dle-hint': D.hintOpen = true; render(); return;
      case 'dle-new': await newFree(); render(); return;
      case 'dle-share': return copy(shareText(), 'Résultat copié !');
      case 'dle-giveup': {
        if (!confirm('Abandonner et voir la réponse ?')) return;
        const r = await api('POST', '/api/dle/free/reveal', { token: D.free.token });
        if (r.ok) toast(`C'était ${r.answer.name} !`);
        await newFree(); render(); return;
      }
    }
  }

  function submit() {
    if (!D.query) return;
    const pick = D.sugs[D.sel] || D.sugs[0];
    if (!pick) { toast('Aucun perso ne correspond.', true); return; }
    guess(pick.id);
  }

  function input(value) {
    D.query = value;
    D.sugs = suggest(D.meta ? D.meta.characters : [], value, cur().ids);
    D.sel = 0;
    render();
  }

  function keydown(e) {
    if (!D.sugs.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      D.sel = (D.sel + (e.key === 'ArrowDown' ? 1 : -1) + D.sugs.length) % D.sugs.length;
      render();
    } else if (e.key === 'Escape') {
      D.sugs = []; render();
    }
  }

  return { enter, view, act, submit, input, keydown, refreshStats: async () => { await refreshStats(); render(); }, state: D };
}
