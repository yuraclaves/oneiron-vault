import { esc } from './util.js';
import { gameUIs } from './games/index.js';

/* global io */
const $app = document.getElementById('app');
const $toast = document.getElementById('toast');
const socket = io();

// ------------------------------------------------------------------ stockage local (pas de compte : juste un jeton par room)
const store = {
  get name() { return localStorage.getItem('tavern.name') || ''; },
  set name(v) { localStorage.setItem('tavern.name', v); },
  sessions() { try { return JSON.parse(localStorage.getItem('tavern.sessions') || '{}'); } catch { return {}; } },
  token(code) { return this.sessions()[code] || null; },
  setToken(code, t) { const s = this.sessions(); s[code] = t; localStorage.setItem('tavern.sessions', JSON.stringify(s)); },
  clearToken(code) { const s = this.sessions(); delete s[code]; localStorage.setItem('tavern.sessions', JSON.stringify(s)); },
};

// ------------------------------------------------------------------ état
const S = {
  screen: 'loading', // loading | home | join | notfound | room | replaced
  mode: null, // home : null | create | join
  error: null,
  join: null,
  room: null,
  offline: false,
  ui: { hideWord: false },
};

const emit = (ev, data) => new Promise((resolve) => {
  let done = false;
  const t = setTimeout(() => { if (!done) resolve({ ok: false, error: 'Le serveur ne répond pas.' }); }, 8000);
  socket.emit(ev, data, (res) => { done = true; clearTimeout(t); resolve(res || { ok: false }); });
});

let toastTimer;
function toast(msg, bad = false) {
  $toast.textContent = msg;
  $toast.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($toast.className = 'toast'), 2600);
}

// ------------------------------------------------------------------ navigation
function go(path, replace = false) {
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState'](null, '', path);
}

async function route() {
  const m = location.pathname.match(/^\/room\/([A-Za-z]{4})\/?$/);
  if (!m) {
    if (S.room) leaveRoomLocal(true);
    S.screen = 'home';
    render();
    return;
  }
  await openRoom(m[1].toUpperCase());
}

async function openRoom(code) {
  if (S.room && S.room.code === code) { S.screen = 'room'; render(); return; }
  S.screen = 'loading';
  render();
  let info;
  try { info = await (await fetch('/api/room/' + code)).json(); } catch { info = { exists: false }; }
  if (!info.exists) { S.screen = 'notfound'; S.join = { code }; render(); return; }
  const token = store.token(code);
  if (token) {
    const res = await emit('room:join', { code, token, name: store.name });
    if (res.ok) return; // room:state suivra
    store.clearToken(code);
  }
  S.join = { code, info, error: null };
  S.screen = 'join';
  render();
}

function leaveRoomLocal(clearToken) {
  if (S.room && clearToken) {
    store.clearToken(S.room.code);
    socket.emit('room:leave', {});
  }
  S.room = null;
}

// ------------------------------------------------------------------ socket
socket.on('room:state', (v) => {
  S.room = v;
  S.screen = 'room';
  if (location.pathname !== '/room/' + v.code) go('/room/' + v.code, true);
  render();
});
socket.on('room:kicked', () => { toast('Tu as été expulsé de la room.', true); S.room = null; go('/'); S.screen = 'home'; render(); });
socket.on('room:replaced', () => { S.screen = 'replaced'; render(); });
socket.on('disconnect', () => { S.offline = true; render(); });
let firstConnect = true;
socket.on('connect', async () => {
  S.offline = false;
  if (firstConnect) { firstConnect = false; return; }
  if (S.room) {
    const res = await emit('room:join', { code: S.room.code, token: store.token(S.room.code), name: store.name });
    if (!res.ok) { S.room = null; toast(res.error || 'Room perdue.', true); go('/'); S.screen = 'home'; }
  }
  render();
});
window.addEventListener('popstate', route);

// ------------------------------------------------------------------ rendu
let lastHTML = '';
function setHTML(html) {
  if (html === lastHTML) return;
  lastHTML = html;
  const active = document.activeElement;
  const keepFocus = active && active.id && $app.contains(active) && active.tagName === 'INPUT' ? { id: active.id, s: active.selectionStart, e: active.selectionEnd } : null;
  const vals = {};
  $app.querySelectorAll('input[id]').forEach((i) => { vals[i.id] = i.value; });
  $app.innerHTML = html;
  for (const [id, v] of Object.entries(vals)) {
    const el = document.getElementById(id);
    if (el && el.tagName === 'INPUT') el.value = v;
  }
  if (keepFocus) {
    const el = document.getElementById(keepFocus.id);
    if (el) { el.focus(); try { el.setSelectionRange(keepFocus.s, keepFocus.e); } catch { /* ignore */ } }
  } else {
    const auto = document.getElementById('clue-input') || document.getElementById('guess-input') || document.getElementById('auto-focus');
    if (auto && !matchMedia('(pointer: coarse)').matches) auto.focus();
  }
}

function shell(inner, right = '') {
  return `<header class="topbar">
    <button class="brand" data-act="home" aria-label="Accueil"><i></i>Taverne d'Eorzéa</button>
    <div class="topbar-right">${right}</div>
  </header>${S.offline ? '<p class="banner-offline">Connexion perdue… tentative de reconnexion.</p>' : ''}${inner}`;
}

function render() {
  let html;
  switch (S.screen) {
    case 'home': html = shell(homeView()); break;
    case 'join': html = shell(joinView()); break;
    case 'notfound': html = shell(notFoundView()); break;
    case 'replaced': html = shell(replacedView()); break;
    case 'room': html = S.room ? roomView() : shell(''); break;
    default: html = '<p class="boot">Chargement…</p>';
  }
  setHTML(html);
}

// ------------------------------------------------------------------ écrans
function homeView() {
  const create = S.mode === 'create';
  const join = S.mode === 'join';
  return `<div class="home">
    <div class="home-title"><h1>Taverne d'Eorzéa</h1><div class="orn"><i></i></div><p>Petits jeux entre potes, sans compte.</p></div>
    <section class="panel">
      <h2 class="panel-title">Qui es-tu ?</h2>
      <label class="field"><span>Ton pseudo</span>
        <input id="pseudo" type="text" maxlength="16" value="${esc(store.name)}" placeholder="Ex. Y'shtola" autocomplete="nickname" ${!S.mode ? 'autofocus' : ''}>
      </label>
      <div class="spacer"></div>
      <ul class="menu">
        <li><button class="menu-item ${create ? 'is-on' : ''}" data-act="mode-create">Créer une room <small>tu es l'hôte</small></button></li>
        <li><button class="menu-item ${join ? 'is-on' : ''}" data-act="mode-join">Rejoindre une room <small>avec un code</small></button></li>
      </ul>
      ${create ? `
        <form data-form="home-create" class="stack" style="margin-top:14px" autocomplete="off">
          <label class="field"><span>Mot de passe (facultatif)</span><input id="pwd-create" name="password" type="password" maxlength="32" placeholder="Laisse vide pour une room ouverte" autocomplete="new-password"></label>
          <button class="btn primary block">Créer la room</button>
        </form>` : ''}
      ${join ? `
        <form data-form="home-join" class="stack" style="margin-top:14px" autocomplete="off">
          <label class="field"><span>Code de la room</span><input id="auto-focus" class="code" name="code" type="text" maxlength="4" placeholder="ABCD" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(S.joinCode || '')}"></label>
          <label class="field"><span>Mot de passe (si la room en a un)</span><input id="pwd-join" name="password" type="password" maxlength="32" autocomplete="off"></label>
          <button class="btn primary block">Rejoindre</button>
        </form>` : ''}
      ${S.error ? `<p class="err">${esc(S.error)}</p>` : ''}
    </section>
    <section class="panel">
      <h2 class="panel-title">Les jeux</h2>
      <ul class="games">
        <li>
          <div class="game-card game-undercover">
            <span class="game-emblem" aria-hidden="true"></span>
            <span class="game-body"><b>Undercover</b><small>Trouve l'imposteur parmi tes potes</small></span>
          </div>
        </li>
        <li>
          <div class="game-card game-wordle is-soon">
            <span class="game-ribbon">Bientôt</span>
            <span class="game-emblem" aria-hidden="true"><i class="tile"></i><i class="tile"></i><i class="tile"></i><i class="tile"></i><i class="tile"></i></span>
            <span class="game-body"><b>Wordle FFXIV</b><small>Devine le mot FFXIV du jour</small></span>
          </div>
        </li>
      </ul>
    </section>
  </div>`;
}

function joinView() {
  const j = S.join;
  return `<div class="home">
    <section class="panel">
      <h2 class="panel-title">Rejoindre la room <small>${j.info.players} joueur${j.info.players > 1 ? 's' : ''} connecté${j.info.players > 1 ? 's' : ''}</small></h2>
      <div class="share" style="margin-bottom:16px"><span class="big">${esc(j.code)}</span>${j.info.hasPassword ? '<span class="lock">protégée par mot de passe</span>' : ''}</div>
      <form data-form="join" class="stack" autocomplete="off">
        <label class="field"><span>Ton pseudo</span><input id="auto-focus" name="name" type="text" maxlength="16" value="${esc(store.name)}" placeholder="Ex. Y'shtola" autocomplete="nickname"></label>
        ${j.info.hasPassword ? `<label class="field"><span>Mot de passe</span><input id="pwd-join2" name="password" type="password" maxlength="32" autocomplete="off"></label>` : ''}
        <button class="btn primary block">Entrer</button>
        ${j.info.inProgress ? '<p class="hint">Une partie est en cours : tu regarderas celle-ci et tu joueras la suivante.</p>' : ''}
      </form>
      ${j.error ? `<p class="err">${esc(j.error)}</p>` : ''}
    </section>
  </div>`;
}

function notFoundView() {
  return `<div class="home"><section class="panel center">
    <h2 class="panel-title">Room introuvable</h2>
    <p class="muted">La room <b>${esc(S.join ? S.join.code : '')}</b> n'existe pas ou a expiré.</p>
    <div class="spacer"></div><button class="btn primary" data-act="home">Retour à l'accueil</button>
  </section></div>`;
}

function replacedView() {
  return `<div class="home"><section class="panel center">
    <h2 class="panel-title">Déjà ouvert ailleurs</h2>
    <p class="muted">Tu t'es connecté à cette room depuis un autre onglet.</p>
    <div class="spacer"></div><button class="btn primary" data-act="retake">Reprendre ici</button>
  </section></div>`;
}

function roomView() {
  const r = S.room;
  const isHost = r.me.isHost;
  const url = `${location.origin}/room/${r.code}`;
  const inGame = r.game.phase !== 'lobby';
  const gameUI = gameUIs[r.gameId];

  const nameMap = new Map(r.players.map((p) => [p.id, p.name]));
  if (r.game.players) for (const p of r.game.players) nameMap.set(p.id, p.name);
  const nameOf = (id) => nameMap.get(id) || '?';
  const ctx = { room: r, me: r.me, isHost, ui: S.ui, nameOf };

  const share = `<section class="panel">
      <h2 class="panel-title">Inviter ${r.hasPassword ? '<small class="lock">mot de passe requis</small>' : ''}</h2>
      <div class="share">
        <span class="big">${esc(r.code)}</span>
        <div class="row">
          <button class="btn sm" data-act="copy-link">Copier le lien</button>
          <button class="btn sm ghost" data-act="copy-code">Copier le code</button>
        </div>
      </div>
      <p class="url" style="margin-top:8px;font-size:13px;color:var(--muted);word-break:break-all">${esc(url)}</p>
    </section>`;

  const picker = !inGame
    ? `<section class="panel">
        <h2 class="panel-title">Jeu <small>${isHost ? 'choisis' : 'choisi par l\'hôte'}</small></h2>
        <ul class="menu">${r.games.map((g) => g.available
          ? `<li><button class="menu-item ${g.id === r.gameId ? 'is-on' : ''}" ${isHost ? `data-act="set-game" data-game="${g.id}"` : 'disabled'}>${esc(g.name)}<small>${g.id === r.gameId ? 'sélectionné' : ''}</small></button></li>`
          : `<li><div class="menu-item static is-off">${esc(g.name)}<small>bientôt</small></div></li>`).join('')}</ul>
      </section>`
    : '';

  const playersPanel = `<section class="panel">
      <h2 class="panel-title">Joueurs <small>${r.players.filter((p) => p.connected).length} en ligne</small></h2>
      <ul class="players">${playerItems(r, inGame, isHost)}</ul>
    </section>`;

  const main = gameUI ? gameUI.render(r.game, ctx) : '';
  const right = `<span class="code-chip" title="Code de la room">${esc(r.code)}</span><button class="btn sm ghost" data-act="leave">Quitter</button>`;

  return shell(`<div class="room-grid">
      <div class="main">${inGame ? '' : share}${main}</div>
      <aside>${playersPanel}${inGame ? share : picker}</aside>
    </div>`, right);
}

function playerItems(r, inGame, isHost) {
  const gp = new Map((r.game.players || []).map((p) => [p.id, p]));
  const roles = { civil: 'Civil', undercover: 'Undercover', mrwhite: 'Mr. White' };
  return r.players.map((p) => {
    const g = gp.get(p.id);
    const out = inGame && g && !g.alive;
    const tags = [
      p.isHost ? '<span class="tag">Hôte</span>' : '',
      p.id === r.me.id ? '<span class="tag dim">Toi</span>' : '',
      inGame && !g ? '<span class="tag dim">Spectateur</span>' : '',
      g && g.left ? '<span class="tag dim">Parti</span>' : g && out && g.role ? `<span class="tag ${g.role}">${roles[g.role]}</span>` : '',
      g && g.role && g.alive ? `<span class="tag ${g.role}">${roles[g.role]}</span>` : '',
    ].join(' ');
    const acts = isHost && !inGame && p.id !== r.me.id
      ? `<div class="acts"><button class="link" data-act="make-host" data-id="${p.id}" ${p.connected ? '' : 'disabled'}>Donner l'hôte</button><button class="link" data-act="kick" data-id="${p.id}">Expulser</button></div>`
      : '';
    return `<li class="${out ? 'out' : ''}"><span class="dot ${p.connected ? '' : 'off'}" title="${p.connected ? 'en ligne' : 'déconnecté'}"></span><span class="name">${esc(p.name)}</span>${tags}${acts}</li>`;
  }).join('');
}

// ------------------------------------------------------------------ actions
async function copy(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    const t = document.createElement('textarea');
    t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); toast(okMsg); } catch { toast(text); }
    t.remove();
  }
}

async function onAct(act, el) {
  const d = { ...el.dataset };
  delete d.act;
  switch (act) {
    case 'home':
      if (S.room) leaveRoomLocal(true);
      S.screen = 'home'; S.mode = null; S.error = null; go('/'); render(); return;
    case 'mode-create': S.mode = S.mode === 'create' ? null : 'create'; S.error = null; keepPseudo(); render(); return;
    case 'mode-join': S.mode = S.mode === 'join' ? null : 'join'; S.error = null; keepPseudo(); render(); return;
    case 'toggle-word': S.ui.hideWord = !S.ui.hideWord; render(); return;
    case 'copy-link': return copy(`${location.origin}/room/${S.room.code}`, 'Lien copié');
    case 'copy-code': return copy(S.room.code, 'Code copié');
    case 'leave':
      if (confirm('Quitter la room ?')) { leaveRoomLocal(true); S.screen = 'home'; S.mode = null; go('/'); render(); }
      return;
    case 'retake': S.screen = 'loading'; S.room = null; render(); return openRoom(location.pathname.split('/').pop().toUpperCase());
    case 'set-game': return errToast(await emit('room:setGame', { gameId: d.game }));
    case 'kick': return errToast(await emit('room:kick', { id: d.id }));
    case 'make-host': return errToast(await emit('room:transferHost', { id: d.id }));
    default:
      if (act.startsWith('game:')) return errToast(await emit('game:action', { type: act.slice(5), payload: d }));
  }
}

function keepPseudo() {
  const p = document.getElementById('pseudo');
  if (p) store.name = p.value.trim();
}

function errToast(res) {
  if (res && !res.ok && res.error) toast(res.error, true);
  return res;
}

async function onSubmit(name, form) {
  const data = Object.fromEntries(new FormData(form).entries());
  if (name === 'home-create' || name === 'home-join') {
    const pseudo = document.getElementById('pseudo').value.trim();
    store.name = pseudo;
    S.error = null;
    if (!pseudo) { S.error = 'Choisis d\'abord un pseudo.'; render(); return; }
    let res;
    if (name === 'home-create') {
      res = await emit('room:create', { name: pseudo, password: data.password });
    } else {
      const code = (data.code || '').toUpperCase().replace(/[^A-Z]/g, '');
      S.joinCode = code;
      if (code.length !== 4) { S.error = 'Le code fait 4 lettres.'; render(); return; }
      res = await emit('room:join', { code, name: pseudo, password: data.password, token: store.token(code) });
    }
    if (!res.ok) { S.error = res.error || 'Impossible de continuer.'; render(); return; }
    store.setToken(res.code, res.token);
    go('/room/' + res.code);
    return;
  }
  if (name === 'join') {
    const pseudo = (data.name || '').trim();
    store.name = pseudo;
    const res = await emit('room:join', { code: S.join.code, name: pseudo, password: data.password });
    if (!res.ok) { S.join.error = res.error; render(); return; }
    store.setToken(res.code, res.token);
    return;
  }
  if (name.startsWith('game:')) {
    const res = await emit('game:action', { type: name.slice(5), payload: data });
    errToast(res);
    if (res.ok) { const i = form.querySelector('input[type=text]'); if (i) i.value = ''; }
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  onAct(el.dataset.act, el);
});
document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  onSubmit(form.dataset.form, form);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'pseudo') store.name = e.target.value.trim();
  if (e.target.classList && e.target.classList.contains('code')) e.target.value = e.target.value.toUpperCase().replace(/[^A-Za-z]/g, '');
});

route();
