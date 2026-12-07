// Blind test façon AMQ : la musique vient d'une vidéo YouTube intégrée (rien n'est hébergé ici).
// Le lecteur YouTube vit HORS de #app (le rendu remplace #app à chaque état) : il est posé par-dessus l'emplacement #bt-slot.
import { esc, avatar } from '../util.js';

/* global YT */
const LS_VOL = 'ov.bt.volume';
const EXP_FALLBACK = [
  { id: 'arr', short: 'ARR', name: 'A Realm Reborn' }, { id: 'hw', short: 'HW', name: 'Heavensward' },
  { id: 'sb', short: 'SB', name: 'Stormblood' }, { id: 'shb', short: 'ShB', name: 'Shadowbringers' },
  { id: 'ew', short: 'EW', name: 'Endwalker' }, { id: 'dt', short: 'DT', name: 'Dawntrail' },
];

let H = null; // { emit, render, toast }
const ui = {
  tracks: null, exps: EXP_FALLBACK, query: '', open: false, hi: 0,
  createExps: EXP_FALLBACK.map((e) => e.id),
  offset: 0, lastServerNow: 0, round: null, phase: null, view: null,
  blocked: false, noticeShown: null,
};
const P = { apiPromise: null, player: null, ready: false, host: null, round: null, vid: null, mode: 'idle', reported: null, started: false, failed: false, playTimer: null, checkTimer: null, song: null };

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
}
const serverNow = () => Date.now() + ui.offset;
const volume = () => { const v = Number(localStorage.getItem(LS_VOL)); return Number.isFinite(v) && localStorage.getItem(LS_VOL) !== null ? Math.max(0, Math.min(100, v)) : 60; };
const expShort = (id) => (ui.exps.find((e) => e.id === id) || { short: id.toUpperCase() }).short;

async function loadTracks() {
  if (ui.tracks) return;
  try {
    const r = await (await fetch('/api/blindtest/tracks')).json();
    ui.tracks = r.tracks.map((t) => ({ ...t, n: norm(`${t.title} ${t.context} ${expShortFrom(r.expansions, t.exp)}`), nt: norm(t.title) }));
    ui.exps = r.expansions;
    if (H) H.render();
  } catch { /* on réessaiera au prochain rendu */ }
}
const expShortFrom = (list, id) => (list.find((e) => e.id === id) || {}).short || id;

function matches(q) {
  if (!ui.tracks) return [];
  const words = norm(q).split(' ').filter(Boolean);
  if (!words.length) return [];
  const list = ui.tracks.filter((t) => words.every((w) => t.n.includes(w)));
  const nq = norm(q);
  list.sort((a, b) => (b.nt.startsWith(nq) - a.nt.startsWith(nq)) || a.title.localeCompare(b.title));
  return list.slice(0, 8);
}

// ------------------------------------------------------------------ lecteur YouTube
function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(true);
  if (!P.apiPromise) {
    P.apiPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(true); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }
  return P.apiPromise;
}

function hostEl() {
  if (P.host) return P.host;
  const h = document.createElement('div');
  h.id = 'bt-host';
  h.className = 'bt-host is-hidden is-masked';
  h.innerHTML = '<div class="bt-yt"><div id="bt-yt"></div></div><div class="bt-mask" id="bt-mask"></div>';
  document.body.appendChild(h);
  P.host = h;
  window.addEventListener('resize', place);
  if (window.ResizeObserver) new ResizeObserver(() => place()).observe(document.body);
  window.addEventListener('scroll', place, { passive: true });
  return h;
}

function place() {
  const h = P.host;
  if (!h) return;
  const slot = document.getElementById('bt-slot');
  if (!slot) { h.classList.add('is-hidden'); return; }
  const r = slot.getBoundingClientRect();
  h.classList.remove('is-hidden');
  Object.assign(h.style, { top: `${r.top + window.scrollY}px`, left: `${r.left + window.scrollX}px`, width: `${r.width}px`, height: `${r.height}px` });
}

async function ensurePlayer() {
  hostEl();
  if (P.player || P.creating) return;
  P.creating = true;
  const ok = await loadApi();
  if (!ok) { P.creating = false; P.apiFailed = true; report('loadFail'); return; }
  P.player = new YT.Player('bt-yt', {
    width: '100%', height: '100%',
    playerVars: { controls: 0, disablekb: 1, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, modestbranding: 1, origin: location.origin },
    events: {
      onReady: () => { P.ready = true; if (ui.view) sync(ui.view); },
      onStateChange: onState,
      onError: () => {
        P.failed = true;
        report('loadFail');
        maskHTML();
      },
    },
  });
}

function report(type) {
  if (!H || P.round == null || P.reported === type) return;
  P.reported = type;
  H.emit('game:action', { type, payload: { round: P.round } });
}

function onState(e) {
  if (!P.song) return;
  if (e.data === YT.PlayerState.PLAYING && P.mode === 'preload') {
    // la vidéo est chargée : pause au point de départ, on prévient le serveur
    P.player.pauseVideo();
    P.player.seekTo(P.song.startSec, true);
    P.mode = 'cued';
    report('ready');
  }
  if (e.data === YT.PlayerState.PLAYING && P.mode === 'play' && ui.blocked) { ui.blocked = false; maskHTML(); }
}

function startPlayback() {
  const s = P.song;
  if (!P.player || !P.ready || P.failed || !s) return;
  const elapsed = Math.max(0, (serverNow() - s.startsAt) / 1000);
  P.mode = 'play';
  P.started = true;
  try {
    P.player.seekTo(s.startSec + elapsed, true);
    P.player.unMute();
    P.player.setVolume(volume());
    P.player.playVideo();
  } catch { /* lecteur pas prêt */ }
  clearTimeout(P.checkTimer);
  P.checkTimer = setTimeout(() => {
    // lecture bloquée par le navigateur (pas encore de clic sur la page) : bouton pour lancer le son
    if (P.player && P.player.getPlayerState && P.player.getPlayerState() !== YT.PlayerState.PLAYING && P.mode === 'play' && !P.failed) {
      ui.blocked = true;
      maskHTML();
    }
  }, 1800);
}

function stopAll() {
  clearTimeout(P.playTimer);
  clearTimeout(P.checkTimer);
  P.song = null; P.round = null; P.vid = null; P.mode = 'idle'; P.started = false; P.failed = false; P.reported = null;
  ui.blocked = false;
  if (P.player && P.ready) { try { P.player.stopVideo(); } catch { /* ignore */ } }
  if (P.host) P.host.classList.add('is-hidden');
}

/** Met le lecteur en phase avec l'état du serveur. */
function sync(g) {
  if (!g || !g.song || g.phase === 'lobby' || g.phase === 'end') { stopAll(); return; }
  hostEl();
  ensurePlayer();
  const s = g.song;
  if (P.round !== s.round || P.vid !== s.yt) {
    clearTimeout(P.playTimer);
    P.round = s.round; P.vid = s.yt; P.reported = null; P.started = false; P.failed = false; P.mode = 'preload'; P.loaded = null; ui.blocked = false;
  }
  P.song = { ...s };
  if (P.apiFailed) report('loadFail');
  if (P.player && P.ready && P.loaded !== s.yt) {
    // préchargement muet : la vidéo démarre, on la met en pause dès qu'elle joue (onState) puis on prévient le serveur
    P.loaded = s.yt;
    try {
      P.player.mute();
      P.player.loadVideoById({ videoId: s.yt, startSeconds: s.startSec });
    } catch { P.failed = true; report('loadFail'); }
  }
  if ((g.phase === 'guess' || g.phase === 'reveal') && !P.started && !P.failed && s.startsAt) {
    clearTimeout(P.playTimer);
    P.playTimer = setTimeout(startPlayback, Math.max(0, s.startsAt - serverNow()));
  }
  if (P.host) P.host.classList.toggle('is-masked', g.phase !== 'reveal');
  maskHTML();
}

function maskHTML() {
  const m = document.getElementById('bt-mask');
  const g = ui.view;
  if (!m || !g) return;
  let inner;
  if (P.failed || P.apiFailed) inner = '<p class="bt-mask-msg">La vidéo ne se lance pas chez toi.<small>Tu peux quand même répondre si tu reconnais la musique d\'après les autres… ou attendre la suivante.</small></p>';
  else if (ui.blocked) inner = '<button class="btn primary" data-act="bt-unmute">▶ Activer le son</button>';
  else if (g.phase === 'loading') inner = `<p class="bt-mask-msg">Chargement de la musique…<small>${g.song ? `${g.song.readyCount}/${g.song.humans} prêt${g.song.readyCount > 1 ? 's' : ''}` : ''}</small></p>`;
  else if (g.phase === 'guess') inner = '<b class="bt-count" id="bt-count"></b><span class="bt-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';
  else inner = '';
  if (m.__html !== inner) { m.innerHTML = inner; m.__html = inner; }
  tick();
}

// ------------------------------------------------------------------ minuterie (sans re-rendu complet)
let ticker = null;
function tick() {
  const g = ui.view;
  if (!g || !g.song) return;
  place();
  const s = g.song;
  let left = null;
  let frac = 0;
  if (g.phase === 'guess' && s.endsAt) {
    left = Math.max(0, Math.min(s.endsAt - s.startsAt, s.endsAt - serverNow()));
    frac = Math.min(1, left / Math.max(1, s.endsAt - s.startsAt));
  } else if (g.phase === 'reveal' && s.revealEndsAt) {
    left = Math.max(0, s.revealEndsAt - serverNow());
  }
  const secs = left == null ? '' : String(Math.ceil(left / 1000));
  const c = document.getElementById('bt-count');
  if (c && c.textContent !== secs) c.textContent = g.phase === 'guess' && serverNow() < s.startsAt ? '' : secs;
  const t = document.getElementById('bt-timer');
  if (t) t.textContent = secs ? `${secs} s` : '';
  const bar = document.getElementById('bt-bar');
  if (bar) bar.style.transform = `scaleX(${g.phase === 'guess' ? frac : 0})`;
}
function ensureTicker(on) {
  if (on && !ticker) ticker = setInterval(tick, 200);
  if (!on && ticker) { clearInterval(ticker); ticker = null; }
}

// ------------------------------------------------------------------ rendu
function expTiles(selected, opts) {
  const list = opts.expansions || ui.exps;
  return `<div class="bt-exps" role="group" aria-label="Extensions">${list.map((e) => {
    const on = selected.includes(e.id);
    const attrs = opts.local ? `data-act="bt-create-exp" data-exp="${e.id}"` : opts.host ? `data-act="game:config" data-exp="${e.id}"` : 'disabled';
    return `<button type="button" class="bt-exp ${on ? 'is-on' : ''}" ${attrs} aria-pressed="${on}" title="${esc(e.name)}">
      <img src="/img/exp/${e.id}.webp" alt="${esc(e.name)}" width="160" height="90" decoding="async">
      <span>${esc(e.short)}${e.count ? ` · ${e.count}` : ''}</span></button>`;
  }).join('')}</div>`;
}

function seg(choices, current, host, key, label) {
  return `<div class="seg" role="radiogroup">${choices.map((c) => `<button type="button" role="radio" aria-checked="${c === current}" class="${c === current ? 'is-on' : ''}" ${host ? `data-act="game:config" data-${key}="${c}"` : 'disabled'}>${label(c)}</button>`).join('')}</div>`;
}

function lobby(g, ctx) {
  const host = ctx.isHost;
  const n = ctx.room.players.filter((p) => p.connected).length;
  const bots = ctx.room.players.filter((p) => p.bot).length;
  const c = g.config;
  const songs = Math.min(c.songs, g.poolSize);
  const songIdx = g.choices.songs.indexOf(c.songs);
  return `
  <section class="panel bt-lobby">
    <h2 class="panel-title">Blind test <small>${n} joueur${n > 1 ? 's' : ''} · ${g.poolSize} musiques</small></h2>
    <p class="muted">Un extrait d'OST se lance, la vidéo est cachée. Tape le titre (la liste te propose les musiques), puis la vidéo se dévoile. +1 point par bonne réponse.</p>
    <div class="field bt-field"><span>Extensions ${host ? '<small>clique pour activer / désactiver</small>' : ''}</span>${expTiles(c.exps, { host, expansions: g.expansions })}</div>
    <div class="setting">
      <div><b>Musiques</b><small>Par partie</small></div>
      <div class="stepper">
        <button type="button" data-act="game:config" data-songs="${g.choices.songs[songIdx - 1]}" ${!host || songIdx <= 0 ? 'disabled' : ''} aria-label="Moins">−</button>
        <output>${c.songs}</output>
        <button type="button" data-act="game:config" data-songs="${g.choices.songs[songIdx + 1]}" ${!host || songIdx >= g.choices.songs.length - 1 ? 'disabled' : ''} aria-label="Plus">+</button>
      </div>
    </div>
    <div class="setting"><div><b>Temps de réponse</b><small>Par musique</small></div>${seg(g.choices.guessSec, c.guessSec, host, 'guess-sec', (s) => `${s} s`)}</div>
    <div class="setting"><div><b>Extrait</b><small>Où commence la musique</small></div>${seg(g.choices.sample, c.sample, host, 'sample', (s) => (s === 'random' ? 'Au hasard' : 'Au début'))}</div>
    <div class="setting">
      <div><b>Bots</b><small>${bots ? `${bots} bot${bots > 1 ? 's' : ''} dans la room` : 'Pour tester seul'}</small></div>
      ${host ? '<button type="button" class="btn sm" data-act="add-bot">+ Ajouter un bot</button>' : `<span class="muted small">${bots}</span>`}
    </div>
    <p class="summary" style="margin-top:12px">${songs} musique${songs > 1 ? 's' : ''} de ${c.guessSec} s${songs < c.songs ? ` <span class="muted">(seulement ${g.poolSize} avec ces extensions)</span>` : ''}.</p>
    ${g.problem ? `<p class="notice warn" style="margin-top:10px">${esc(g.problem)}</p>` : ''}
    <div class="btns">${host ? `<button class="btn primary" data-act="game:start" ${g.problem ? 'disabled' : ''}>Lancer la partie</button>` : '<p class="muted">L\'hôte règle la partie et la lance.</p>'}</div>
  </section>
  <section class="panel">
    <details class="rules">
      <summary>Comment on joue</summary>
      <ol>
        <li>Chaque manche lance un extrait de musique (vidéo YouTube cachée), au même moment pour tout le monde.</li>
        <li>Tape quelques lettres du titre, du lieu ou du boss (ex. « titan », « kugane ») et choisis dans la liste. Tu peux changer d'avis jusqu'à la fin du temps.</li>
        <li>À la fin du temps, la vidéo se dévoile avec le bon titre et la réponse de chacun : +1 point par bonne réponse.</li>
        <li>« Passer » : si tout le monde passe, on avance sans attendre. Le son se règle en bas de l'écran.</li>
      </ol>
    </details>
  </section>`;
}

function scoreboard(g, ctx) {
  const rows = g.players.slice().sort((a, b) => b.score - a.score);
  return `<aside class="panel bt-board"><h2 class="panel-title">Scores</h2><ol class="board-list">${rows.map((p, i) => {
    const rank = rows.findIndex((x) => x.score === p.score) + 1;
    const mark = g.phase === 'reveal' ? (p.correct ? '<i class="bt-ok">+1</i>' : '') : '';
    return `<li class="board-row${rank <= 3 ? ' r' + rank : ''}${p.id === ctx.me.id ? ' is-me' : ''}${p.left ? ' is-left' : ''}">
      <span class="board-rank">${rank}</span>${avatar(p, 'sm')}<span class="board-name">${esc(p.name)}</span><span class="board-pts">${p.score}${mark}</span></li>`;
  }).join('')}</ol></aside>`;
}

function plates(g, ctx) {
  const n = g.players.length;
  const size = n <= 4 ? 'm' : 's';
  return `<ul class="plates bt-plates size-${size}">${g.players.map((p, i) => {
    const isMe = p.id === ctx.me.id;
    let body = '';
    if (g.phase === 'reveal') body = `<div class="bt-ans ${p.correct ? 'ok' : 'no'}">${p.answer ? esc(p.answer) : '<i>pas de réponse</i>'}</div>`;
    else if (g.phase === 'guess') body = p.answered ? '<div class="bt-ans wait">a répondu</div>' : '';
    else if (g.phase === 'loading') body = p.failed ? '<div class="bt-ans no">vidéo bloquée</div>' : p.ready ? '' : '<div class="bt-ans wait">charge…</div>';
    const tags = [p.bot ? '<span class="tag bot">Bot</span>' : '', isMe ? '<span class="tag dim">toi</span>' : '', p.left ? '<span class="tag dim">parti</span>' : ''].join('');
    const cls = ['plate', isMe ? 'is-me' : '', p.left || p.connected === false ? 'is-off' : '', g.phase === 'reveal' && p.correct ? 'is-right' : '', g.phase === 'guess' && p.answered ? 'has-answer' : ''].join(' ');
    return `<li class="${cls}" style="--i:${i}"><div class="pl-head">${avatar(p, 'xl')}<span class="pl-name">${esc(p.name)}</span><span class="pl-tags">${tags || '&nbsp;'}</span><span class="pl-count bt-score">${p.score} pt${p.score > 1 ? 's' : ''}</span></div><div class="pl-body">${body}</div></li>`;
  }).join('')}</ul>`;
}

function answerBox(g) {
  if (!g.me.isPlayer) return '<p class="muted bt-spect">Tu regardes cette partie : tu joueras la suivante.</p>';
  const list = ui.open ? matches(ui.query) : [];
  const hi = Math.min(ui.hi, Math.max(0, list.length - 1));
  const drop = list.length
    ? `<ul class="bt-drop" role="listbox" id="bt-drop">${list.map((t, i) => `<li role="option" aria-selected="${i === hi}"><button type="button" class="${i === hi ? 'is-hi' : ''}" data-act="bt-pick" data-id="${esc(t.id)}"><b>${esc(t.title)}</b><small>${esc(t.context)} · ${esc(expShort(t.exp))}</small></button></li>`).join('')}</ul>`
    : ui.open && ui.query.trim().length >= 2 && ui.tracks ? '<ul class="bt-drop"><li class="bt-none">Aucun titre ne correspond</li></ul>' : '';
  const mine = g.me.answer;
  return `<form class="bt-answer" data-form="bt-answer" autocomplete="off">
      <div class="bt-ac">${drop}<input id="bt-answer" type="text" maxlength="80" placeholder="${ui.tracks ? 'Titre, lieu ou boss…' : 'Chargement de la liste…'}" value="${esc(ui.query)}" aria-label="Ta réponse" aria-autocomplete="list" aria-controls="bt-drop" ${g.phase === 'guess' ? '' : 'disabled'}></div>
      <button class="btn primary" ${g.phase === 'guess' ? '' : 'disabled'}>Valider</button>
    </form>
    <p class="bt-mine">${mine ? `Ta réponse : <b>${esc(mine.title)}</b> <span class="muted">(${esc(expShort(mine.exp))})</span>` : g.phase === 'guess' ? '<span class="muted">Choisis un titre dans la liste</span>' : '&nbsp;'}</p>`;
}

function revealBox(g, ctx) {
  const t = g.song && g.song.track;
  if (!t) return '';
  const me = g.players.find((p) => p.id === ctx.me.id);
  const verdict = me ? (me.correct ? '<span class="bt-verdict ok">Bien joué ! +1</span>' : `<span class="bt-verdict no">${me.answer ? 'Raté' : 'Pas de réponse'}</span>`) : '';
  return `<div class="bt-reveal"><b>${esc(t.title)}</b><span>${esc(t.context)} · ${esc(expShort(t.exp))}</span>${verdict}<em>${g.song.correctCount}/${g.players.filter((p) => !p.left).length} ont trouvé</em></div>`;
}

function stage(g, ctx) {
  const label = g.phase === 'loading' ? 'Chargement…' : g.phase === 'guess' ? 'Qu\'est-ce que c\'est ?' : 'Réponse';
  const skipN = g.players.filter((p) => p.skipped).length;
  const humans = g.players.filter((p) => !p.bot && !p.left && p.connected).length;
  const foot = [];
  if (g.me.isPlayer && (g.phase === 'guess' || g.phase === 'reveal')) {
    foot.push(`<button class="btn sm ${g.me.skipped ? 'primary' : 'ghost'}" data-act="game:skip">${g.phase === 'guess' ? 'Passer' : 'Suivante'} <small>${skipN}/${humans + g.players.filter((p) => p.bot && !p.left).length}</small></button>`);
  }
  foot.push(`<label class="bt-vol"><span>Son</span><input id="bt-vol" type="range" min="0" max="100" step="1" value="${volume()}" aria-label="Volume"></label>`);
  if (ctx.isHost) foot.push('<button class="link" data-act="game:stop">Arrêter la partie</button>');
  return `<div class="bt-stage">
    ${scoreboard(g, ctx)}
    <div class="bt-main">
      <p class="statusline">Musique <b>${g.round}</b>/${g.total} · ${label} <span class="bt-timer" id="bt-timer"></span></p>
      ${g.notice ? `<p class="notice warn bt-notice">${esc(g.notice)}</p>` : ''}
      <div class="bt-video"><div class="bt-slot" id="bt-slot"></div><div class="bt-bar"><i id="bt-bar"></i></div></div>
      ${g.phase === 'reveal' ? revealBox(g, ctx) : answerBox(g)}
      ${plates(g, ctx)}
      <div class="bt-foot">${foot.join('')}</div>
    </div>
  </div>`;
}

function endView(g, ctx) {
  const e = g.end;
  const rows = e.ranking.map((r) => {
    const p = g.players.find((x) => x.id === r.id) || { name: '?' };
    return `<li class="board-row${r.rank <= 3 ? ' r' + r.rank : ''}${r.id === ctx.me.id ? ' is-me' : ''}"><span class="board-rank">${r.rank}</span>${avatar(p, 'sm')}<span class="board-name">${esc(p.name)}${p.bot ? ' <span class="tag bot">Bot</span>' : ''}</span><span class="board-pts">${r.score}<small>/${e.played}</small></span></li>`;
  }).join('');
  const winners = e.winners.map((id) => (g.players.find((p) => p.id === id) || {}).name).filter(Boolean);
  const songs = e.songs.map((s, i) => `<li><span class="bt-n">${i + 1}</span><span class="bt-s"><b>${esc(s.title)}</b><small>${esc(s.context)} · ${esc(expShort(s.exp))} · ${s.correct.length} bonne${s.correct.length > 1 ? 's' : ''} réponse${s.correct.length > 1 ? 's' : ''}</small></span><a href="https://www.youtube.com/watch?v=${esc(s.yt)}" target="_blank" rel="noopener">YouTube</a></li>`).join('');
  return `<div class="bt-end">
    <p class="statusline big">${winners.length ? `Victoire de <b>${winners.map(esc).join(' & ')}</b>` : 'Partie terminée'}</p>
    ${g.notice ? `<p class="notice warn">${esc(g.notice)}</p>` : ''}
    <section class="panel bt-final"><h2 class="panel-title">Classement final</h2><ol class="board-list">${rows}</ol></section>
    <div class="stage-foot">${ctx.isHost
      ? '<div class="row"><button class="btn primary" data-act="game:replay">Rejouer</button><button class="btn" data-act="game:lobby">Retour au salon</button></div>'
      : '<p class="muted">L\'hôte peut relancer une partie.</p>'}</div>
    ${songs ? `<details class="rules bt-songs"><summary>Les ${e.songs.length} musiques de la partie</summary><ol>${songs}</ol></details>` : ''}
  </div>`;
}

function render(g, ctx) {
  loadTracks();
  if (g.phase === 'lobby') return lobby(g, ctx);
  if (g.phase === 'end') return endView(g, ctx);
  return stage(g, ctx);
}

/** Appelé après chaque rendu de main.js (room = état de la room si le blind test est le jeu en cours, sinon null). */
function afterRender(room) {
  const g = room && room.game && room.game.id === 'blindtest' ? room.game : null;
  if (g && g.serverNow && g.serverNow !== ui.lastServerNow) {
    ui.lastServerNow = g.serverNow;
    ui.offset = g.serverNow - Date.now();
  }
  if (g && g.round !== ui.round) {
    ui.round = g.round; ui.query = ''; ui.open = false; ui.hi = 0;
    const i = document.getElementById('bt-answer');
    if (i) i.value = '';
  }
  if (g && g.notice && g.notice !== ui.noticeShown && H) { ui.noticeShown = g.notice; }
  ui.view = g;
  ensureTicker(!!(g && (g.phase === 'guess' || g.phase === 'reveal')));
  sync(g);
  requestAnimationFrame(place);
}

let lastPick = { id: null, at: 0 };
function pickTrack(id) {
  const t = ui.tracks && ui.tracks.find((x) => x.id === id);
  if (!t) return;
  if (lastPick.id === id && Date.now() - lastPick.at < 600) return; // pointerdown puis click
  lastPick = { id, at: Date.now() };
  ui.query = t.title; ui.open = false; ui.hi = 0;
  const i = document.getElementById('bt-answer');
  if (i) i.value = t.title;
  H.emit('game:action', { type: 'answer', payload: { track: t.id } }).then((r) => { if (r && !r.ok && r.error) H.toast(r.error, true); });
  H.render();
}

function act(name, el, d) {
  if (name === 'bt-pick') return pickTrack(d.id);
  if (name === 'bt-create-exp') {
    const has = ui.createExps.includes(d.exp);
    if (has && ui.createExps.length === 1) { H.toast('Garde au moins une extension.', true); return; }
    ui.createExps = has ? ui.createExps.filter((e) => e !== d.exp) : ui.exps.map((e) => e.id).filter((e) => e === d.exp || ui.createExps.includes(e));
    H.render();
    return;
  }
  if (name === 'bt-unmute') {
    ui.blocked = false;
    if (P.player) { try { P.player.unMute(); P.player.setVolume(volume()); P.player.playVideo(); } catch { /* ignore */ } }
    if (P.mode !== 'play') startPlayback();
    maskHTML();
  }
}

function submit() {
  const list = matches(ui.query);
  if (!list.length) { H.toast('Choisis un titre dans la liste.', true); return; }
  const exact = list.find((t) => t.nt === norm(ui.query));
  pickTrack((exact || list[Math.min(ui.hi, list.length - 1)]).id);
}

function input(e) {
  if (e.target.id === 'bt-answer') {
    ui.query = e.target.value; ui.open = true; ui.hi = 0;
    H.render();
  } else if (e.target.id === 'bt-vol') {
    const v = Number(e.target.value);
    localStorage.setItem(LS_VOL, String(v));
    if (P.player && P.ready && P.mode === 'play') { try { P.player.setVolume(v); if (v > 0) P.player.unMute(); } catch { /* ignore */ } }
  }
}

function keydown(e) {
  if (e.target.id !== 'bt-answer') return;
  const n = matches(ui.query).length;
  if (e.key === 'ArrowDown' && n) { e.preventDefault(); ui.open = true; ui.hi = (ui.hi + 1) % n; H.render(); }
  else if (e.key === 'ArrowUp' && n) { e.preventDefault(); ui.hi = (ui.hi - 1 + n) % n; H.render(); }
  else if (e.key === 'Escape') { ui.open = false; H.render(); }
}

/** Création de room depuis l'accueil : tuiles d'extensions (état local, envoyé à la création). */
function createTiles() {
  loadTracks();
  return expTiles(ui.createExps, { local: true });
}

export default {
  id: 'blindtest',
  init(hooks) {
    H = hooks;
    // choix dans la liste dès l'appui : la liste est reconstruite à chaque mise à jour de la room,
    // un clic (appui + relâche) pourrait tomber entre deux rendus
    document.addEventListener('pointerdown', (e) => {
      const b = e.target.closest && e.target.closest('[data-act="bt-pick"]');
      if (!b || e.button > 0) return;
      e.preventDefault();
      pickTrack(b.dataset.id);
    });
  },
  render,
  afterRender,
  act,
  submit,
  input,
  keydown,
  createTiles,
  createExps: () => ui.createExps.slice(),
};
