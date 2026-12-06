import { esc, avatar } from '../util.js';

const ROLE = { civil: 'Civil', undercover: 'Undercover' };
const tag = (role) => `<span class="tag ${role}">${ROLE[role] || ''}</span>`;
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

export default {
  id: 'undercover',
  render(g, ctx) {
    if (g.phase === 'lobby') return lobby(g, ctx);
    return [guide(g, ctx), wordCard(g, ctx), phase(g, ctx)].join('');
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

// ------------------------------------------------------------------ bandeau d'instruction
function guide(g, ctx) {
  const nm = ctx.nameOf;
  let step = `Manche ${g.round}`;
  let what = '';
  switch (g.phase) {
    case 'clues': {
      const mine = g.turn.id === ctx.me.id;
      step += ` · Tour ${g.turn.tour}/${g.tours}`;
      what = mine ? 'À toi : écris ton indice !' : `${esc(nm(g.turn.id))} écrit son indice…`;
      break;
    }
    case 'vote':
      step += ' · Vote';
      what = !g.vote.canVote ? 'Les joueurs votent' : g.vote.myVote ? 'Vote pris en compte (tu peux changer d\'avis)' : 'Clique sur le joueur le plus suspect';
      break;
    case 'result':
      step += ' · Résultat';
      what = `${esc(nm(g.result.id))} est éliminé`;
      break;
    case 'end':
      step = 'Fin de partie';
      what = g.end.winner.side === 'civilians' ? 'Victoire des Civils' : 'Victoire des Undercover';
      break;
  }
  return `<section class="panel tight"><div class="guide"><span class="step">${step}</span><span class="what">${what}</span></div></section>`;
}

function wordCard(g, ctx) {
  const me = g.me;
  if (!me.isPlayer) {
    return `<section class="panel tight"><div class="wordcard"><div><span class="lbl">Spectateur</span><span class="word none">Tu rejoindras la prochaine partie.</span></div></div></section>`;
  }
  const hidden = ctx.ui.hideWord;
  const body = `<span class="lbl">${me.alive || g.phase === 'end' ? 'Ton mot' : 'Ton mot (tu es éliminé)'}</span><span class="word ${hidden ? 'hidden' : ''}">${hidden ? '••••••' : esc(me.word)}</span>`;
  return `<section class="panel tight"><div class="wordcard"><div>${body}</div><button class="btn sm ghost" data-act="toggle-word">${hidden ? 'Afficher' : 'Masquer'}</button></div></section>`;
}

// ------------------------------------------------------------------ phases
function phase(g, ctx) {
  switch (g.phase) {
    case 'clues': return clues(g, ctx);
    case 'vote': return vote(g, ctx);
    case 'result': return result(g, ctx);
    case 'end': return end(g, ctx);
    default: return '';
  }
}

const playerOf = (g, id) => g.players.find((p) => p.id === id) || { id, name: '?' };

/** Tableau des indices de la manche : une ligne par joueur (ordre de parole), une colonne par tour. */
function clueBoard(g, ctx, { live }) {
  const tours = g.tours;
  const head = `<div class="cb-row cb-head"><span></span>${Array.from({ length: tours }, (_, i) => `<span class="${live && g.turn.tour === i + 1 ? 'on' : ''}">Tour ${i + 1}</span>`).join('')}</div>`;
  const rows = g.order.map((id) => {
    const p = playerOf(g, id);
    const cells = [];
    for (let t = 1; t <= tours; t++) {
      const c = g.clues.find((x) => x.id === id && x.round === g.round && x.tour === t);
      const now = live && g.turn.tour === t && g.turn.id === id;
      let inner = '';
      let cls = '';
      if (c) { inner = c.text ? esc(c.text) : 'passé'; cls = c.text ? 'done' : 'skip'; }
      else if (now) { inner = p.bot ? 'réfléchit…' : 'écrit…'; cls = 'now'; }
      cells.push(`<span class="cb-cell ${cls}">${inner}</span>`);
    }
    const isNow = live && g.turn.id === id;
    return `<div class="cb-row ${isNow ? 'is-now' : ''} ${p.connected === false ? 'is-off' : ''}">
      <span class="cb-who">${avatar(p, 'sm')}<span class="nm">${esc(p.name)}</span>${p.bot ? '<span class="tag bot">Bot</span>' : ''}${id === ctx.me.id ? '<span class="tag dim">toi</span>' : ''}</span>${cells.join('')}</div>`;
  }).join('');
  return `<div class="clueboard" style="--tours:${tours}">${head}${rows}</div>`;
}

function clues(g, ctx) {
  const nm = ctx.nameOf;
  const cur = playerOf(g, g.turn.id);
  const meTurn = g.turn.id === ctx.me.id;
  const form = meTurn
    ? `<form class="clue-form" data-form="game:clue" autocomplete="off">
         <input id="clue-input" name="text" type="text" maxlength="40" placeholder="Ton indice (un mot ou une courte phrase)" enterkeyhint="send">
         <button class="btn primary">Envoyer</button>
       </form>`
    : '';
  const hostSkip = ctx.isHost && !meTurn && !cur.bot && cur.connected === false
    ? `<div class="btns"><button class="btn sm ghost" data-act="game:skip">Passer ${esc(nm(g.turn.id))} (déconnecté)</button></div>`
    : '';
  return `<section class="panel">
    <h2 class="panel-title">Indices <small>manche ${g.round} · ${g.tours} tours</small></h2>
    ${clueBoard(g, ctx, { live: true })}
    ${form}${hostSkip}
    ${history(g, ctx)}
  </section>`;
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
  return out ? `<details class="rules history" style="margin-top:14px"><summary>Indices des manches précédentes</summary><div style="padding:0 14px 12px">${out}</div></details>` : '';
}

function vote(g, ctx) {
  const v = g.vote;
  const tiles = v.candidates.map((id) => {
    const p = playerOf(g, id);
    const mine = v.myVote === id;
    const self = id === ctx.me.id;
    const voted = v.voted.includes(id);
    const inner = `${avatar(p, 'xl')}<span class="vt-name">${esc(p.name)}</span>
      <span class="vt-sub">${self ? 'toi' : p.bot ? 'bot' : ''}</span>
      ${voted ? '<span class="vt-voted" title="a voté">✓</span>' : ''}
      ${mine ? '<span class="vt-mine">Ton vote</span>' : ''}`;
    if (!v.canVote || self) return `<li><div class="vote-tile ${self ? 'is-self' : ''}" aria-disabled="true">${inner}</div></li>`;
    return `<li><button class="vote-tile ${mine ? 'is-on' : ''}" data-act="game:vote" data-target="${id}" aria-pressed="${mine}">${inner}</button></li>`;
  }).join('');
  const waiting = g.players.filter((p) => p.alive && !v.voted.includes(p.id) && p.connected).map((p) => esc(p.name));
  return `<section class="panel">
    <h2 class="panel-title">Vote <small>${v.voted.length}/${v.expected} ont voté</small></h2>
    ${v.tie ? `<p class="notice" style="margin-bottom:12px">Égalité ! Nouveau vote entre ${v.tie.candidates.map((id) => esc(ctx.nameOf(id))).join(' et ')}.</p>` : ''}
    <ul class="vote-grid">${tiles}</ul>
    <p class="muted small" style="margin-top:12px">${waiting.length ? `En attente de : ${waiting.join(', ')}` : 'Tout le monde a voté.'}</p>
    ${ctx.isHost && v.voted.length ? `<div class="btns"><button class="btn sm ghost" data-act="game:closeVote">Clôturer le vote maintenant</button></div>` : ''}
  </section>
  <section class="panel">
    <h2 class="panel-title">Indices de la manche</h2>
    ${clueBoard(g, ctx, { live: false })}
  </section>`;
}

function result(g, ctx) {
  const nm = ctx.nameOf;
  const r = g.result;
  const p = playerOf(g, r.id);
  const votes = r.votes.map((x) => `<li><b>${esc(nm(x.voter))}</b> → ${esc(nm(x.target))}</li>`).join('');
  const next = ctx.isHost
    ? `<div class="btns" style="justify-content:center"><button class="btn primary" data-act="game:continue">${r.next === 'end' ? 'Voir le résultat' : 'Manche suivante'}</button></div>`
    : `<p class="muted center" style="margin-top:14px">En attente de l'hôte…</p>`;
  return `<section class="panel">
    <div class="reveal">
      ${avatar(p, 'xl')}
      <div class="who">${esc(nm(r.id))}</div>
      <p class="was">était ${tag(r.role)} · son mot : <b>${esc(r.word)}</b></p>
      ${r.random ? '<p class="small muted">Égalité persistante : tirage au sort.</p>' : ''}
    </div>
    <ul class="tally">${votes}</ul>
    ${next}
  </section>`;
}

function end(g, ctx) {
  const nm = ctx.nameOf;
  const e = g.end;
  const civ = e.winner.side === 'civilians';
  const why = civ ? 'Tous les Undercover ont été démasqués.' : 'Les Undercover sont aussi nombreux que les Civils.';
  const rows = e.roles
    .map((r) => {
      const p = playerOf(g, r.id);
      return `<tr><td><span class="cell-who">${avatar(p, 'sm')}${p.left ? '<span class="muted">(parti)</span> ' : ''}${esc(nm(r.id))}${r.id === ctx.me.id ? ' <span class="tag dim">toi</span>' : ''}</span></td><td>${tag(r.role)}</td><td>${esc(r.word)}</td></tr>`;
    })
    .join('');
  return `<section class="panel">
    <div class="win"><h2 class="${civ ? 'civilians' : 'impostors'}">${civ ? 'Les Civils gagnent' : 'Les Undercover gagnent'}</h2><p>${why}</p></div>
    <div class="words">
      <div class="wordcard"><span class="lbl">Mot des Civils</span><span class="word">${esc(e.civilWord)}</span></div>
      <div class="wordcard"><span class="lbl">Mot des Undercover</span><span class="word">${esc(e.undercoverWord)}</span></div>
    </div>
    <hr class="sep">
    <table class="roles">${rows}</table>
    ${ctx.isHost
      ? `<div class="btns"><button class="btn primary" data-act="game:replay">Rejouer</button><button class="btn" data-act="game:lobby">Retour au salon</button></div>`
      : `<p class="muted center" style="margin-top:14px">L'hôte peut relancer une partie.</p>`}
  </section>`;
}
