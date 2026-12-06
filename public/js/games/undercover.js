import { esc, avatar } from '../util.js';

const ROLE = { civil: 'Civil', undercover: 'Undercover' };
const tag = (role) => `<span class="tag ${role}">${ROLE[role] || ''}</span>`;
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

export default {
  id: 'undercover',
  render(g, ctx) {
    if (g.phase === 'lobby') return lobby(g, ctx);
    return table(g, ctx);
  },
};

function toursPicker(current, host, choices = [2, 3]) {
  return `<div class="seg" role="radiogroup" aria-label="Nombre de tours">${choices
    .map((t) => `<button type="button" role="radio" aria-checked="${t === current}" class="${t === current ? 'is-on' : ''}" ${host ? `data-act="game:config" data-tours="${t}"` : 'disabled'}>${t} tours</button>`)
    .join('')}</div>`;
}

// ------------------------------------------------------------------ salon
function lobby(g, ctx) {
  const n = ctx.room.players.filter((p) => p.connected).length;
  const bots = ctx.room.players.filter((p) => p.bot).length;
  const { undercovers, tours } = g.config;
  const civils = Math.max(0, n - undercovers);
  const host = ctx.isHost;
  return `
  <section class="panel">
    <h2 class="panel-title">Undercover <small>${plural(n, 'joueur', 'joueurs')} · ${g.wordPairs} paires de mots</small></h2>
    <p class="muted">Tout le monde reçoit un mot, sauf que les Undercover ont un mot voisin. Indices à tour de rôle, puis vote : démasque-les… ou fonds-toi dans la masse.</p>
    <div class="spacer"></div>
    <div class="setting">
      <div><b>Undercover</b><small>Reçoivent un mot voisin du vôtre</small></div>
      <div class="stepper">
        <button type="button" data-act="game:config" data-undercovers="${undercovers - 1}" ${!host || undercovers <= 1 ? 'disabled' : ''} aria-label="Moins">−</button>
        <output>${undercovers}</output>
        <button type="button" data-act="game:config" data-undercovers="${undercovers + 1}" ${!host || undercovers >= g.limits.maxImpostors ? 'disabled' : ''} aria-label="Plus">+</button>
      </div>
    </div>
    <div class="setting">
      <div><b>Tours d'indices</b><small>Par manche, avant chaque vote</small></div>
      ${toursPicker(tours, host, g.tourChoices)}
    </div>
    <div class="setting">
      <div><b>Bots</b><small>${bots ? `${plural(bots, 'bot', 'bots')} dans la room` : 'Pour tester seul ou compléter la table'}</small></div>
      ${host ? `<button type="button" class="btn sm" data-act="add-bot">+ Ajouter un bot</button>` : `<span class="muted small">${bots}</span>`}
    </div>
    <p class="summary" style="margin-top:12px">
      ${n >= 3 ? `Avec ${plural(n, 'joueur', 'joueurs')} : <b>${plural(civils, 'Civil', 'Civils')}</b>, <b>${plural(undercovers, 'Undercover', 'Undercover')}</b>, ${tours} tours d'indices par manche.` : `Il faut au moins 3 joueurs. Partage le lien${host ? ' ou ajoute des bots' : ''} !`}
    </p>
    ${g.problem && n >= 3 ? `<p class="notice warn" style="margin-top:10px">${esc(g.problem)}</p>` : ''}
    <div class="btns">
      ${host
        ? `<button class="btn primary" data-act="game:start" ${g.problem ? 'disabled' : ''}>Lancer la partie</button>`
        : `<p class="muted">L'hôte règle la partie et la lance. En attendant, relis les règles ↓</p>`}
    </div>
  </section>
  <section class="panel">
    <details class="rules">
      <summary>Rappel des règles</summary>
      <ol>
        <li>Chaque joueur voit un mot en haut de son écran. Les Civils ont tous le même, les Undercover un mot voisin (ils ne savent pas qu'ils sont Undercover !).</li>
        <li>Chacun écrit un indice sur son mot, à tour de rôle : joueur 1, 2, 3… puis on recommence, pendant ${tours} tours.</li>
        <li>Ensuite, tout le monde vote en cliquant sur le joueur le plus suspect. Son rôle est révélé.</li>
        <li>Les Civils gagnent quand tous les Undercover sont éliminés. Les Undercover gagnent quand ils sont aussi nombreux que les Civils.</li>
      </ol>
    </details>
  </section>`;
}

// ------------------------------------------------------------------ écran de partie : une rangée de plaques
const playerOf = (g, id) => g.players.find((p) => p.id === id) || { id, name: '?' };

function statusLine(g, ctx) {
  const nm = (id) => `<b>${esc(ctx.nameOf(id))}</b>`;
  const round = g.round > 1 ? `Manche ${g.round} · ` : '';
  switch (g.phase) {
    case 'clues':
      return `${round}Tour ${g.turn.tour}/${g.tours} · ${g.turn.id === ctx.me.id ? '<b>À toi d\'écrire</b>' : `À ${nm(g.turn.id)}`}`;
    case 'vote': {
      const v = g.vote;
      const hint = v.tie ? 'Égalité, on revote' : !v.canVote ? 'Les autres votent' : v.myVote ? 'Tu peux changer d\'avis' : 'Clique sur le plus suspect';
      return `${round}Vote · ${hint} · ${v.voted.length}/${v.expected}`;
    }
    case 'result': {
      const r = g.result;
      return `${nm(r.id)} est éliminé · ${ROLE[r.role] || ''} <span class="muted">(mot : ${esc(r.word)})</span>`;
    }
    case 'end':
      return g.end.winner.side === 'civilians' ? 'Victoire des <b>Civils</b>' : 'Victoire des <b>Undercover</b>';
    default:
      return '';
  }
}

function wordPill(g, ctx) {
  if (!g.me.isPlayer) return `<div class="wordpill"><span>Spectateur</span></div>`;
  const hidden = ctx.ui.hideWord;
  return `<div class="wordpill"><span>Ton mot</span><b class="${hidden ? 'hidden' : ''}">${hidden ? '••••••' : esc(g.me.word)}</b><button data-act="toggle-word">${hidden ? 'Afficher' : 'Masquer'}</button></div>`;
}

function plate(g, ctx, p, extra) {
  const live = g.phase === 'clues';
  const isNow = live && g.turn.id === p.id;
  const isMe = p.id === ctx.me.id;
  const v = g.phase === 'vote' ? g.vote : null;
  const canClick = !!(v && v.canVote && !isMe && p.alive && v.candidates.includes(p.id));
  const picked = !!(v && v.myVote === p.id);
  const voted = !!(v && v.voted.includes(p.id));
  const isVictim = g.phase === 'result' && g.result.id === p.id;
  const tags = [
    p.bot ? '<span class="tag bot">Bot</span>' : '',
    isMe ? '<span class="tag dim">toi</span>' : '',
    p.left ? '<span class="tag dim">parti</span>' : p.role ? `<span class="tag ${p.role}">${ROLE[p.role]}</span>` : '',
  ].join('');
  const head = `${avatar(p, 'xl')}<span class="pl-name">${esc(p.name)}</span><span class="pl-tags">${tags || '&nbsp;'}</span>`;
  const badges = `${voted ? '<span class="pl-check" title="a voté">✓</span>' : ''}${picked ? '<span class="pl-pick">Ton vote</span>' : ''}${
    g.phase === 'result' && g.result.counts[p.id] !== undefined ? `<span class="pl-count">${g.result.counts[p.id]} vote${g.result.counts[p.id] > 1 ? 's' : ''}</span>` : ''}`;
  const headEl = canClick
    ? `<button class="pl-head" data-act="game:vote" data-target="${p.id}" aria-pressed="${picked}">${head}</button>`
    : `<div class="pl-head">${head}</div>`;
  const cls = ['plate', isNow ? 'is-now' : '', !p.alive ? 'is-out' : '', isMe ? 'is-me' : '', canClick ? 'can-vote' : '', picked ? 'is-picked' : '', isVictim ? 'is-victim' : '', p.connected === false && p.alive ? 'is-off' : '', v && p.alive && !v.candidates.includes(p.id) ? 'is-excluded' : ''].join(' ');
  return `<li class="${cls}" style="--i:${extra.i}">${headEl}${badges}<div class="pl-body">${extra.body}</div></li>`;
}

function clueStack(g, ctx, p) {
  const mine = g.clues.filter((c) => c.round === g.round && c.id === p.id);
  const items = mine.map((c, i) => `<li class="pc ${i === mine.length - 1 ? 'latest' : ''} ${c.text ? '' : 'skip'}"><i>T${c.tour}</i><span>${c.text ? esc(c.text) : 'passé'}</span></li>`);
  const live = g.phase === 'clues';
  let extra = '';
  if (live && g.turn.id === p.id) {
    if (p.id === ctx.me.id) {
      extra = `<form class="pl-form" data-form="game:clue" autocomplete="off">
        <input id="clue-input" name="text" type="text" maxlength="40" placeholder="Ton indice…" enterkeyhint="send" aria-label="Ton indice">
        <button class="btn sm primary">Envoyer</button></form>`;
    } else if (p.connected === false && !p.bot) {
      extra = `<li class="pc wait">hors ligne…</li>${ctx.isHost ? `<li class="pl-skip"><button class="link" data-act="game:skip">Passer son tour</button></li>` : ''}`;
    } else {
      extra = `<li class="pc wait">${p.bot ? 'réfléchit' : 'écrit'}<span class="dots"></span></li>`;
    }
  }
  const list = items.join('') + (extra.startsWith('<form') ? '' : extra);
  return `${list ? `<ul class="pl-clues">${list}</ul>` : ''}${extra.startsWith('<form') ? extra : ''}`;
}

function endBody(g, p) {
  const r = g.end.roles.find((x) => x.id === p.id);
  return r ? `<div class="pl-word">${esc(r.word)}</div>` : '';
}

function table(g, ctx) {
  const n = g.players.length;
  const size = n <= 4 ? 'l' : n <= 6 ? 'm' : 's';
  const plates = g.players.map((p, i) => plate(g, ctx, p, { i, body: g.phase === 'end' ? endBody(g, p) : clueStack(g, ctx, p) })).join('');

  let foot = '';
  if (g.phase === 'vote') {
    if (ctx.isHost && g.vote.voted.length) foot = `<button class="btn sm ghost" data-act="game:closeVote">Clôturer le vote maintenant</button>`;
  } else if (g.phase === 'result') {
    foot = ctx.isHost
      ? `<button class="btn primary" data-act="game:continue">${g.result.next === 'end' ? 'Voir le résultat' : 'Manche suivante'}</button>`
      : `<p class="muted">En attente de l'hôte…</p>`;
    if (g.result.random) foot = `<p class="muted small">Égalité persistante : tirage au sort.</p>` + foot;
  } else if (g.phase === 'end') {
    foot = `<p class="endwords"><span>Civils : <b>${esc(g.end.civilWord)}</b></span><span>Undercover : <b>${esc(g.end.undercoverWord)}</b></span></p>`
      + (ctx.isHost
        ? `<div class="row"><button class="btn primary" data-act="game:replay">Rejouer</button><button class="btn" data-act="game:lobby">Retour au salon</button></div>`
        : `<p class="muted">L'hôte peut relancer une partie.</p>`);
  }
  return `${wordPill(g, ctx)}
    <p class="statusline ${g.phase === 'end' ? 'big' : ''}">${statusLine(g, ctx)}</p>
    <ul class="plates size-${size}">${plates}</ul>
    <div class="stage-foot">${foot}</div>
    ${g.phase === 'clues' || g.phase === 'vote' ? history(g, ctx) : ''}`;
}

function history(g, ctx) {
  if (g.round < 2) return '';
  const nm = ctx.nameOf;
  let out = '';
  for (let r = 1; r < g.round; r++) {
    const ids = [...new Set(g.clues.filter((c) => c.round === r).map((c) => c.id))];
    const items = ids.map((id) => `<b>${esc(nm(id))}</b> : ${g.clues.filter((c) => c.round === r && c.id === id).map((c) => (c.text ? esc(c.text) : '<i>passé</i>')).join(', ')}`);
    if (items.length) out += `<h3>Manche ${r}</h3><p>${items.join(' · ')}</p>`;
  }
  return out ? `<details class="rules history"><summary>Indices des manches précédentes</summary><div style="padding:0 14px 12px">${out}</div></details>` : '';
}
