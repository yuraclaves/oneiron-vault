import { esc, avatar } from './util.js';
import { gameUIs } from './games/index.js';
import { createDle } from './dle.js';

/* global io */
const $app = document.getElementById('app');
const $toast = document.getElementById('toast');
const socket = io();

// ------------------------------------------------------------------ stockage local (jeton par room ; le compte, facultatif, est un cookie httpOnly)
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
  user: null, // compte connecté (facultatif) : { id, pseudo, avatar }
  modal: null, // null | 'auth' | 'profile'
  authTab: 'login',
  modalError: null,
  busy: false,
  boardPeriod: 'week', // week | total
  board: null,
};

// ------------------------------------------------------------------ comptes (API REST du serveur)
async function api(method, url, body, raw = false) {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: raw ? { 'content-type': body.type || 'application/octet-stream' } : body ? { 'content-type': 'application/json' } : {},
      body: raw ? body : body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.error) data.error = 'Erreur ' + res.status;
    return { ok: res.ok && data.ok !== false, ...data };
  } catch {
    return { ok: false, error: 'Connexion impossible.' };
  }
}
async function loadMe() {
  const r = await api('GET', '/api/me');
  S.user = r.ok ? r.user : null;
}
function frShort(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
async function loadBoard() {
  const period = S.boardPeriod || 'week';
  const r = await api('GET', '/api/scores?period=' + period);
  S.board = r.ok ? r : { entries: [], period, error: r.error };
  if (S.screen === 'home') render();
}
/** Après connexion / déconnexion : la socket est relancée pour porter le nouveau cookie. */
function refreshSocket() {
  socket.disconnect();
  socket.connect();
}

/** Recadre au carré (centre) et redimensionne à 256 px, en WEBP (ou JPEG si non supporté). */
async function prepareAvatar(file) {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('Image JPG, PNG ou WEBP uniquement.');
  if (file.size > 2 * 1024 * 1024) throw new Error('Image trop lourde (2 Mo max).');
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('Image illisible.');
  const side = Math.min(bmp.width, bmp.height);
  const size = Math.min(256, side);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  const toBlob = (type, q) => new Promise((r) => c.toBlob(r, type, q));
  let blob = await toBlob('image/webp', 0.86);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/jpeg', 0.88);
  return blob;
}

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

const blindtestUI = gameUIs.blindtest;
const dle = createDle({ api, toast, copy: (t, m) => copy(t, m), render: () => render(), getUser: () => S.user });

// ------------------------------------------------------------------ navigation
function go(path, replace = false) {
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState'](null, '', path);
}

async function route() {
  if (/^\/eorzeadle\/?$/.test(location.pathname)) {
    if (S.room) leaveRoomLocal(true);
    S.screen = 'dle';
    render();
    dle.enter();
    return;
  }
  const m = location.pathname.match(/^\/room\/([A-Za-z]{4})\/?$/);
  if (!m) {
    if (S.room) leaveRoomLocal(true);
    S.screen = 'home';
    render();
    loadBoard();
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
  $app.querySelectorAll('input[id]:not([type=file]):not([type=radio])').forEach((i) => { vals[i.id] = i.value; });
  $app.innerHTML = html;
  for (const [id, v] of Object.entries(vals)) {
    const el = document.getElementById(id);
    if (el && el.tagName === 'INPUT' && el.type !== 'file') el.value = v;
  }
  if (keepFocus) {
    const el = document.getElementById(keepFocus.id);
    if (el) { el.focus(); try { el.setSelectionRange(keepFocus.s, keepFocus.e); } catch { /* ignore */ } }
  } else {
    const auto = document.getElementById('clue-input') || document.getElementById('dle-input') || document.getElementById('bt-answer') || document.getElementById('modal-focus') || document.getElementById('auto-focus');
    if (auto && !matchMedia('(pointer: coarse)').matches) auto.focus();
  }
}

function accountButton() {
  return S.user
    ? `<button class="acct" data-act="open-profile" title="Mon profil">${avatar(S.user, 'sm')}<span>${esc(S.user.pseudo)}</span></button>`
    : `<button class="btn sm ghost" data-act="open-auth" data-tab="login">Connexion</button>`;
}

function shell(inner, right = '') {
  return `<header class="topbar">
    <button class="brand" data-act="home" aria-label="Accueil"><i></i>Oneiron Vault</button>
    <div class="topbar-right">${right}${accountButton()}</div>
  </header>${S.offline ? '<p class="banner-offline">Connexion perdue… tentative de reconnexion.</p>' : ''}${inner}${modalView()}`;
}

function modalView() {
  if (!S.modal) return '';
  const err = S.modalError ? `<p class="err">${esc(S.modalError)}</p>` : '';
  let body;
  if (S.modal === 'auth') {
    const signup = S.authTab === 'signup';
    body = `<h2 class="panel-title">${signup ? 'Créer un compte' : 'Connexion'}</h2>
      <div class="seg block" role="tablist">
        <button type="button" class="${!signup ? 'is-on' : ''}" data-act="auth-tab" data-tab="login">Connexion</button>
        <button type="button" class="${signup ? 'is-on' : ''}" data-act="auth-tab" data-tab="signup">Inscription</button>
      </div>
      <form data-form="${signup ? 'signup' : 'login'}" class="stack" style="margin-top:14px">
        <label class="field"><span>Pseudo</span><input id="modal-focus" name="pseudo" type="text" maxlength="16" autocomplete="username" value="${esc(S.user ? '' : store.name)}"></label>
        <label class="field"><span>Mot de passe${signup ? ' (6 caractères min.)' : ''}</span><input id="auth-pwd" name="password" type="password" maxlength="72" autocomplete="${signup ? 'new-password' : 'current-password'}"></label>
        <button class="btn primary block" ${S.busy ? 'disabled' : ''}>${signup ? 'Créer mon compte' : 'Se connecter'}</button>
      </form>
      ${err}
      <p class="hint">Pas d'e-mail demandé. Le compte est facultatif : il sert à garder ton pseudo et ta photo de profil.</p>`;
  } else {
    const u = S.user;
    body = `<h2 class="panel-title">Mon profil</h2>
      <div class="profile-head">
        ${avatar(u, 'xl')}
        <div class="stack">
          <label class="btn sm ${S.busy ? 'is-busy' : ''}">Changer la photo<input id="avatar-file" type="file" accept="image/png,image/jpeg,image/webp" hidden></label>
          <p class="hint">JPG, PNG ou WEBP, 2 Mo max. Recadrée en carré 256 px.</p>
        </div>
      </div>
      <form data-form="profile" class="clue-form" autocomplete="off">
        <input id="profile-pseudo" name="pseudo" type="text" maxlength="16" value="${esc(u.pseudo)}" aria-label="Pseudo">
        <button class="btn primary" ${S.busy ? 'disabled' : ''}>Renommer</button>
      </form>
      ${err}
      <div class="btns"><button class="btn sm ghost" data-act="logout">Se déconnecter</button><button class="link danger-link" data-act="delete-account">Supprimer mon compte</button></div>`;
  }
  return `<div class="modal-back" data-act="close-modal"></div>
    <div class="modal" role="dialog" aria-modal="true"><section class="panel">
      <button class="modal-x" data-act="close-modal" aria-label="Fermer">×</button>${body}
    </section></div>`;
}

function render() {
  let html;
  switch (S.screen) {
    case 'home': html = shell(homeView()); break;
    case 'join': html = shell(joinView()); break;
    case 'notfound': html = shell(notFoundView()); break;
    case 'replaced': html = shell(replacedView()); break;
    case 'room': html = S.room ? roomView() : shell(''); break;
    case 'dle': html = shell(dle.view()); break;
    default: html = '<p class="boot">Chargement…</p>';
  }
  setHTML(html);
  for (const g of Object.values(gameUIs)) if (g.afterRender) g.afterRender(S.screen === 'room' && S.room && S.room.gameId === g.id ? S.room : null);
}

// ------------------------------------------------------------------ écrans
function createGame() {
  return S.createGame === 'blindtest' ? 'blindtest' : 'undercover';
}

function homeView() {
  const create = S.mode === 'create';
  const join = S.mode === 'join';
  return `<div class="home">
    <div class="home-title"><h1>Oneiron Vault</h1><div class="orn"><i></i></div></div>
    <div class="home-cols">
    <div class="home-main">
    <section class="panel">
      <h2 class="panel-title">Qui es-tu ?</h2>
      ${S.user
        ? `<div class="me-card">${avatar(S.user, 'lg')}<div><b>${esc(S.user.pseudo)}</b><small>connecté avec ton compte</small></div><button class="btn sm ghost" data-act="open-profile">Profil</button></div>`
        : `<div class="me-row">${avatar({ name: store.name || '?' }, 'lg')}<label class="field grow"><span>Ton pseudo</span>
        <input id="pseudo" type="text" maxlength="16" value="${esc(store.name)}" placeholder="Ex. Y'shtola" autocomplete="nickname" ${!S.mode ? 'autofocus' : ''}>
      </label></div>
      <p class="hint">Pas besoin de compte pour jouer. Envie d'une photo de profil ? <button class="link" data-act="open-auth" data-tab="signup">Créer un compte</button> ou <button class="link" data-act="open-auth" data-tab="login">se connecter</button>.</p>`}
      <div class="spacer"></div>
      <ul class="menu">
        <li><button class="menu-item ${create ? 'is-on' : ''}" data-act="mode-create">Créer une room <small>tu es l'hôte</small></button></li>
        <li><button class="menu-item ${join ? 'is-on' : ''}" data-act="mode-join">Rejoindre une room <small>avec un code</small></button></li>
      </ul>
      ${create ? `
        <form data-form="home-create" class="stack" style="margin-top:14px" autocomplete="off">
          <div class="field"><span>Jeu</span>
            <div class="seg block" role="radiogroup">
              ${[['undercover', 'Undercover'], ['blindtest', 'Blind test']].map(([id, label]) => `<button type="button" role="radio" aria-checked="${createGame() === id}" class="${createGame() === id ? 'is-on' : ''}" data-act="pick-create-game" data-game="${id}">${label}</button>`).join('')}
            </div>
          </div>
          <label class="field"><span>Mot de passe (facultatif)</span><input id="pwd-create" name="password" type="password" maxlength="32" placeholder="Laisse vide pour une room ouverte" autocomplete="new-password"></label>
          ${createGame() === 'blindtest' ? `<div class="field"><span>Extensions <small>clique pour activer / désactiver</small></span>${blindtestUI.createTiles()}</div>` : `
          <div class="field"><span>Tours d'indices par manche</span>
            <div class="seg" role="radiogroup">
              ${[2, 3].map((t) => `<label class="${(S.tours || 2) === t ? 'is-on' : ''}"><input type="radio" name="tours" value="${t}" ${(S.tours || 2) === t ? 'checked' : ''} data-act="pick-tours" data-tours="${t}" hidden>${t} tours</label>`).join('')}
            </div>
          </div>`}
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
          <button class="game-card game-undercover" data-act="create-game" data-game="undercover">
            <span class="game-emblem" aria-hidden="true"></span>
            <span class="game-body"><b>Undercover</b><small>Trouve l'imposteur parmi tes potes</small></span>
          </button>
        </li>
        <li>
          <button class="game-card game-blindtest" data-act="create-game" data-game="blindtest">
            <span class="game-emblem" aria-hidden="true"></span>
            <span class="game-body"><b>Blind test</b><small>Reconnais les OST de FFXIV, façon AMQ</small></span>
          </button>
        </li>
        <li>
          <button class="game-card game-dle" data-act="open-dle">
            <span class="game-emblem" aria-hidden="true"></span>
            <span class="game-body"><b>Eorzéadle</b><small>Devine le perso du jour, en solo</small></span>
          </button>
        </li>
      </ul>
    </section>
    </div>
    ${boardView()}
    </div>
  </div>`;
}

function boardRow(r, meId) {
  const medal = r.rank <= 3 ? ' r' + r.rank : '';
  const mine = meId && r.id === meId ? ' is-me' : '';
  return `<li class="board-row${medal}${mine}">
    <span class="board-rank">${r.rank}</span>
    ${avatar({ name: r.pseudo, avatar: r.avatar }, 'sm')}
    <span class="board-name">${esc(r.pseudo)}</span>
    <span class="board-pts">${r.points}<small>pts</small></span>
  </li>`;
}

function boardView() {
  const b = S.board || { entries: [], period: S.boardPeriod || 'week' };
  const period = S.boardPeriod || 'week';
  const entries = b.entries || [];
  const me = b.me;
  const meId = S.user && S.user.id;
  const tip = esc(b.rulesText || 'Les points se gagnent en partie (Undercover) et à Eorzéadle du jour.');
  const rows = entries.length
    ? entries.map((r) => boardRow(r, meId)).join('')
    : `<li class="board-empty">${S.board ? (period === 'week' ? 'Personne n\'a encore de points cette semaine.' : 'Personne n\'a encore de points.') : 'Chargement…'}</li>`;
  let foot = '';
  if (!S.user) {
    foot = '<p class="hint">Crée un compte pour apparaître au classement</p>';
  } else if (me && me.rank && !me.inTop) {
    foot = `<ol class="board-list board-me">${boardRow(me, meId)}</ol>`;
  } else if (me && !me.rank) {
    foot = '<p class="hint">Pas encore de points — joue pour apparaître ici.</p>';
  }
  let range = '';
  if (period === 'week' && b.from && b.to) {
    const [y, m, d] = b.to.split('-').map(Number);
    const endIso = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
    range = `<p class="board-range">${esc(frShort(b.from))} – ${esc(frShort(endIso))}</p>`;
  }
  return `<aside class="home-board"><section class="panel board-panel">
    <h2 class="panel-title">Classement<button type="button" class="board-q" data-tip="${tip}" aria-label="Règles du classement">?</button></h2>
    <div class="seg block" role="tablist">
      <button type="button" class="${period === 'week' ? 'is-on' : ''}" data-act="board-period" data-period="week">Cette semaine</button>
      <button type="button" class="${period === 'total' ? 'is-on' : ''}" data-act="board-period" data-period="total">Total</button>
    </div>
    ${range}
    <ol class="board-list">${rows}</ol>
    ${foot}
  </section></aside>`;
}

function joinView() {
  const j = S.join;
  return `<div class="home">
    <section class="panel">
      <h2 class="panel-title">Rejoindre la room <small>${j.info.players} joueur${j.info.players > 1 ? 's' : ''} connecté${j.info.players > 1 ? 's' : ''}</small></h2>
      <div class="share" style="margin-bottom:16px"><span class="big">${esc(j.code)}</span>${j.info.hasPassword ? '<span class="lock">protégée par mot de passe</span>' : ''}</div>
      <form data-form="join" class="stack" autocomplete="off">
        ${S.user
          ? `<div class="me-card">${avatar(S.user, 'lg')}<div><b>${esc(S.user.pseudo)}</b><small>tu entres avec ton compte</small></div></div>`
          : `<label class="field"><span>Ton pseudo</span><input id="auto-focus" name="name" type="text" maxlength="16" value="${esc(store.name)}" placeholder="Ex. Y'shtola" autocomplete="nickname"></label>`}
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
  const right = inGame
    ? `<button class="code-chip mini" data-act="copy-link" title="Copier le lien d'invitation">${esc(r.code)}</button><button class="btn sm ghost" data-act="leave">Quitter</button>`
    : `<span class="code-chip" title="Code de la room">${esc(r.code)}</span><button class="btn sm ghost" data-act="leave">Quitter</button>`;

  if (inGame) return shell(`<div class="stage">${main}</div>`, right);
  return shell(`<div class="room-grid">
      <div class="main">${inGame ? '' : share}${main}</div>
      <aside>${playersPanel}${inGame ? share : picker}</aside>
    </div>`, right);
}

function playerItems(r, inGame, isHost) {
  const gp = new Map((r.game.players || []).map((p) => [p.id, p]));
  const roles = { civil: 'Civil', undercover: 'Undercover' };
  return r.players.map((p) => {
    const g = gp.get(p.id);
    const out = inGame && g && !g.alive;
    const tags = [
      p.isHost ? '<span class="tag">Hôte</span>' : '',
      p.bot ? '<span class="tag bot">Bot</span>' : '',
      p.id === r.me.id ? '<span class="tag dim">Toi</span>' : '',
      inGame && !g ? '<span class="tag dim">Spectateur</span>' : '',
      g && g.left ? '<span class="tag dim">Parti</span>' : g && out && g.role ? `<span class="tag ${g.role}">${roles[g.role]}</span>` : '',
      g && g.role && g.alive ? `<span class="tag ${g.role}">${roles[g.role]}</span>` : '',
    ].join(' ');
    const acts = isHost && !inGame && p.id !== r.me.id
      ? p.bot
        ? `<div class="acts"><button class="link" data-act="remove-bot" data-id="${p.id}">Retirer le bot</button></div>`
        : `<div class="acts"><button class="link" data-act="make-host" data-id="${p.id}" ${p.connected ? '' : 'disabled'}>Donner l'hôte</button><button class="link" data-act="kick" data-id="${p.id}">Expulser</button></div>`
      : '';
    return `<li class="${out ? 'out' : ''}"><span class="av-wrap">${avatar(p, 'md')}<span class="dot ${p.connected ? '' : 'off'}" title="${p.connected ? 'en ligne' : 'déconnecté'}"></span></span><span class="name">${esc(p.name)}</span>${tags}${acts}</li>`;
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
      S.screen = 'home'; S.mode = null; S.error = null; go('/'); render(); loadBoard(); return;
    case 'board-period':
      S.boardPeriod = d.period === 'total' ? 'total' : 'week';
      S.board = null;
      render();
      return loadBoard();
    case 'open-dle': S.mode = null; S.error = null; go('/eorzeadle'); return route();
    case 'mode-create': S.mode = S.mode === 'create' ? null : 'create'; S.error = null; keepPseudo(); render(); return;
    case 'mode-join': S.mode = S.mode === 'join' ? null : 'join'; S.error = null; keepPseudo(); render(); return;
    case 'toggle-word': S.ui.hideWord = !S.ui.hideWord; render(); return;
    case 'pick-tours': S.tours = Number(d.tours) || 2; render(); return;
    case 'pick-create-game': S.createGame = d.game === 'blindtest' ? 'blindtest' : 'undercover'; keepPseudo(); render(); return;
    case 'create-game':
      S.createGame = d.game === 'blindtest' ? 'blindtest' : 'undercover'; S.mode = 'create'; S.error = null; keepPseudo(); render();
      { const f = document.querySelector('[data-form="home-create"]'); if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      return;
    case 'add-bot': return errToast(await emit('room:addBot', {}));
    case 'remove-bot': return errToast(await emit('room:removeBot', { id: d.id }));
    case 'open-auth': keepPseudo(); S.modal = 'auth'; S.authTab = d.tab || 'login'; S.modalError = null; render(); return;
    case 'auth-tab': S.authTab = d.tab; S.modalError = null; render(); return;
    case 'open-profile': S.modal = 'profile'; S.modalError = null; render(); return;
    case 'close-modal': S.modal = null; S.modalError = null; render(); return;
    case 'logout':
      await api('POST', '/api/auth/logout');
      S.user = null; S.modal = null; refreshSocket(); toast('Déconnecté'); render(); if (S.screen === 'dle') dle.refreshStats(); loadBoard(); return;
    case 'delete-account':
      if (!confirm('Supprimer définitivement ton compte et ta photo ?')) return;
      { const r = await api('DELETE', '/api/me'); if (!r.ok) { S.modalError = r.error; render(); return; } }
      S.user = null; S.modal = null; refreshSocket(); toast('Compte supprimé'); render(); loadBoard(); return;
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
      if (act.startsWith('dle-')) return dle.act(act, el);
      if (act.startsWith('bt-')) return blindtestUI.act(act, el, d);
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
  if (name === 'login' || name === 'signup') {
    S.busy = true; S.modalError = null; render();
    const r = await api('POST', name === 'login' ? '/api/auth/login' : '/api/auth/signup', { pseudo: data.pseudo, password: data.password });
    S.busy = false;
    if (!r.ok) { S.modalError = r.error; render(); return; }
    S.user = r.user; S.modal = name === 'signup' ? 'profile' : null; store.name = r.user.pseudo;
    refreshSocket();
    if (S.screen === 'dle') dle.refreshStats();
    loadBoard();
    toast(name === 'signup' ? 'Compte créé ! Ajoute une photo ?' : `Re-bonjour ${r.user.pseudo} !`);
    render();
    return;
  }
  if (name === 'profile') {
    S.busy = true; S.modalError = null; render();
    const r = await api('PATCH', '/api/me', { pseudo: data.pseudo });
    S.busy = false;
    if (!r.ok) { S.modalError = r.error; render(); return; }
    S.user = r.user; store.name = r.user.pseudo; toast('Pseudo mis à jour (prochaine room)'); render();
    return;
  }
  if (name === 'home-create' || name === 'home-join') {
    const pseudo = S.user ? S.user.pseudo : document.getElementById('pseudo').value.trim();
    if (!S.user) store.name = pseudo;
    S.error = null;
    if (!pseudo) { S.error = 'Choisis d\'abord un pseudo.'; render(); return; }
    let res;
    if (name === 'home-create') {
      res = createGame() === 'blindtest'
        ? await emit('room:create', { name: pseudo, password: data.password, game: 'blindtest', exps: blindtestUI.createExps() })
        : await emit('room:create', { name: pseudo, password: data.password, tours: Number(data.tours) || S.tours || 2 });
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
    const pseudo = S.user ? S.user.pseudo : (data.name || '').trim();
    if (!S.user) store.name = pseudo;
    const res = await emit('room:join', { code: S.join.code, name: pseudo, password: data.password });
    if (!res.ok) { S.join.error = res.error; render(); return; }
    store.setToken(res.code, res.token);
    return;
  }
  if (name === 'dle-guess') return dle.submit();
  if (name === 'bt-answer') return blindtestUI.submit(form);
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
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'avatar-file' || !e.target.files || !e.target.files[0]) return;
  S.busy = true; S.modalError = null; render();
  try {
    const blob = await prepareAvatar(e.target.files[0]);
    const r = await api('PUT', '/api/me/avatar', blob, true);
    if (!r.ok) throw new Error(r.error);
    S.user = r.user; toast('Photo mise à jour');
  } catch (err) {
    S.modalError = err.message || 'Échec de l\'envoi.';
  }
  S.busy = false; render();
});
document.addEventListener('keydown', (e) => {
  if (e.target && e.target.id === 'dle-input') dle.keydown(e);
  if (e.target && e.target.id === 'bt-answer') blindtestUI.keydown(e);
  if (e.key === 'Escape' && S.modal) { S.modal = null; render(); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'pseudo') store.name = e.target.value.trim();
  if (e.target.id === 'dle-input') dle.input(e.target.value);
  if (e.target.id === 'bt-answer' || e.target.id === 'bt-vol') blindtestUI.input(e);
  if (e.target.classList && e.target.classList.contains('code')) e.target.value = e.target.value.toUpperCase().replace(/[^A-Za-z]/g, '');
});

blindtestUI.init({ emit, render: () => render(), toast });
loadMe().finally(route);
