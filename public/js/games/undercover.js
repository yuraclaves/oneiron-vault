import { esc } from '../util.js';

const ROLE = { civil: 'Civil', undercover: 'Undercover', mrwhite: 'Mr. White' };
const tag = (role) => `<span class="tag ${role}">${ROLE[role] || ''}</span>`;
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

export default {
  id: 'undercover',
  render(g, ctx) {
    if (g.phase === 'lobby') return lobby(g, ctx);
    return [guide(g, ctx), wordCard(g, ctx), phase(g, ctx)].join('');
  },
};

// ------------------------------------------------------------------ salon
function lobby(g, ctx) {
  const n = ctx.room.players.filter((p) => p.connected).length;
  const { undercovers, mrwhite } = g.config;
  const civils = Math.max(0, n - undercovers - (mrwhite ? 1 : 0));
  const host = ctx.isHost;
  return `
  <section class="panel">
    <h2 class="panel-title">Undercover <small>${n} joueur${n > 1 ? 's' : ''} · ${g.wordPairs} paires de mots</small></h2>
    <p class="muted">Tout le monde reçoit un mot proche, sauf les imposteurs. À toi de les démasquer… ou de te fondre dans la masse.</p>
    <div class="spacer"></div>
    <div class="setting">
      <div><b>Undercover</b><small>Reçoivent un mot voisin du vôtre</small></div>
      <div class="stepper">
        <button type="button" data-act="game:config" data-undercovers="${undercovers - 1}" ${!host || undercovers <= 0 ? 'disabled' : ''} aria-label="Moins">−</button>
        <output>${undercovers}</output>
        <button type="button" data-act="game:config" data-undercovers="${undercovers + 1}" ${!host || undercovers >= g.limits.maxImpostors ? 'disabled' : ''} aria-label="Plus">+</button>
      </div>
    </div>
    <div class="setting">
      <div><b>Mr. White</b><small>N'a aucun mot, doit bluffer</small></div>
      <button type="button" class="switch" role="switch" aria-checked="${mrwhite}" data-act="game:config" data-mrwhite="${!mrwhite}" ${host ? '' : 'disabled'} aria-label="Mr. White"></button>
    </div>
    <p class="summary" style="margin-top:12px">
      ${n >= 3 ? `Avec ${plural(n, 'joueur', 'joueurs')} : <b>${plural(civils, 'Civil', 'Civils')}</b>, <b>${plural(undercovers, 'Undercover', 'Undercover')}</b>${mrwhite ? ', <b>1 Mr. White</b>' : ''}.` : 'Il faut au moins 3 joueurs. Partage le lien !'}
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
        <li>Chaque joueur voit un mot en haut de son écran. Les Civils ont le même mot, les Undercover un mot voisin, Mr. White rien du tout.</li>
        <li>À tour de rôle, donne un indice sur ton mot sans le dire. Tu peux l'écrire ici ou le dire sur Discord.</li>
        <li>Ensuite, tout le monde vote pour éliminer un suspect. Son rôle est révélé.</li>
        <li>Les Civils gagnent quand tous les imposteurs sont éliminés. Les imposteurs gagnent quand ils sont aussi nombreux que les Civils.</li>
        <li>Mr. White éliminé a une dernière chance : deviner le mot des Civils.</li>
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
      step += ' · Indices';
      what = mine ? 'À toi : donne un indice !' : `${esc(nm(g.turn.id))} donne son indice`;
      break;
    }
    case 'vote':
      step += ' · Vote';
      what = !g.me.isPlayer ? 'Les joueurs votent' : !g.me.alive ? 'Les autres votent' : g.vote.myVote ? 'Vote pris en compte (tu peux changer)' : 'Vote pour le joueur le plus suspect';
      break;
    case 'whiteGuess':
      step += ' · Mr. White';
      what = g.result.canGuess ? 'Devine le mot des Civils !' : 'Mr. White tente de deviner le mot…';
      break;
    case 'result':
      step += ' · Résultat';
      what = `${esc(nm(g.result.id))} est éliminé`;
      break;
    case 'end':
      step = 'Fin de partie';
      what = g.end.winner.side === 'civilians' ? 'Victoire des Civils' : 'Victoire des imposteurs';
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
  let body;
  if (me.isWhite) {
    body = `<span class="lbl">Tu es Mr. White</span><span class="word none">Tu n'as pas de mot : écoute les autres et bluffe.</span>`;
  } else {
    body = `<span class="lbl">${me.alive || g.phase === 'end' ? 'Ton mot' : 'Ton mot (tu es éliminé)'}</span><span class="word ${hidden ? 'hidden' : ''}">${hidden ? '••••••' : esc(me.word)}</span>`;
  }
  const toggle = me.isWhite ? '' : `<button class="btn sm ghost" data-act="toggle-word">${hidden ? 'Afficher' : 'Masquer'}</button>`;
  return `<section class="panel tight"><div class="wordcard"><div>${body}</div>${toggle}</div></section>`;
}

// ------------------------------------------------------------------ phases
function phase(g, ctx) {
  switch (g.phase) {
    case 'clues': return clues(g, ctx);
    case 'vote': return vote(g, ctx);
    case 'whiteGuess':
    case 'result': return result(g, ctx);
    case 'end': return end(g, ctx);
    default: return '';
  }
}

function clueFor(g, id, round) {
  return g.clues.find((c) => c.id === id && c.round === round);
}

function clues(g, ctx) {
  const nm = ctx.nameOf;
  const meTurn = g.turn.id === ctx.me.id;
  const rows = g.order
    .map((id, i) => {
      const c = clueFor(g, id, g.round);
      const state = i < g.turn.index ? 'done' : i === g.turn.index ? 'now' : 'later';
      const text = c ? (c.text ? esc(c.text) : 'à l\'oral') : state === 'now' ? 'parle…' : '';
      return `<li class="${state}"><span class="n">${i + 1}</span><span class="who">${esc(nm(id))}${id === ctx.me.id ? ' <span class="tag dim">toi</span>' : ''}</span><span class="clue ${c && !c.text ? 'oral' : ''}">${text}</span></li>`;
    })
    .join('');

  const form = meTurn
    ? `<form class="clue-form" data-form="game:clue" autocomplete="off">
         <input id="clue-input" name="text" type="text" maxlength="40" placeholder="Ton indice (un mot ou une courte phrase)" enterkeyhint="send">
         <button class="btn primary">Envoyer</button>
       </form>
       <div class="btns" style="margin-top:10px"><button class="btn sm ghost" data-act="game:next">Je l'ai dit à l'oral</button></div>`
    : '';
  const hostBtns = ctx.isHost
    ? `<div class="btns">
         ${!meTurn ? `<button class="btn sm ghost" data-act="game:next">Passer ${esc(nm(g.turn.id))}</button>` : ''}
         <button class="btn sm ghost" data-act="game:skipToVote">Passer au vote</button>
       </div>`
    : '';

  return `<section class="panel">
    <h2 class="panel-title">Ordre de parole <small>donne ton indice sans dire ton mot</small></h2>
    <ol class="order">${rows}</ol>
    ${form}${hostBtns}
    ${history(g, ctx)}
  </section>`;
}

function history(g, ctx) {
  if (g.round < 2) return '';
  const nm = ctx.nameOf;
  let out = '';
  for (let r = 1; r < g.round; r++) {
    const items = g.clues.filter((c) => c.round === r).map((c) => `<b>${esc(nm(c.id))}</b> : ${c.text ? esc(c.text) : '<i>oral</i>'}`);
    if (items.length) out += `<h3>Manche ${r}</h3><p>${items.join(' · ')}</p>`;
  }
  return out ? `<details class="rules history" style="margin-top:14px"><summary>Indices des manches précédentes</summary><div style="padding:0 14px 12px">${out}</div></details>` : '';
}

function vote(g, ctx) {
  const nm = ctx.nameOf;
  const v = g.vote;
  const canVote = g.me.isPlayer && g.me.alive;
  const items = v.candidates
    .map((id) => {
      const mine = v.myVote === id;
      const self = id === ctx.me.id;
      const inner = `<span>${esc(nm(id))}${self ? ' <span class="tag dim">toi</span>' : ''}</span><span class="check">${mine ? '✓ ton vote' : ''}</span>`;
      if (!canVote || self) return `<li><div class="menu-item static ${self ? 'is-off' : ''}">${inner}</div></li>`;
      return `<li><button class="menu-item ${mine ? 'is-on' : ''}" data-act="game:vote" data-target="${id}">${inner}</button></li>`;
    })
    .join('');
  const voters = g.players.filter((p) => p.alive);
  const chips = voters.map((p) => `<span class="chip ${v.voted.includes(p.id) ? 'ok' : ''}">${esc(p.name)} ${v.voted.includes(p.id) ? '✓' : '…'}</span>`).join('');
  return `<section class="panel">
    <h2 class="panel-title">Vote <small>${v.voted.length}/${v.expected} ont voté</small></h2>
    ${v.tie ? `<p class="notice" style="margin-bottom:12px">Égalité ! Nouveau vote entre ${v.tie.candidates.map((id) => esc(nm(id))).join(' et ')}.</p>` : ''}
    <ul class="menu votes">${items}</ul>
    <div class="voted-list">${chips}</div>
    ${ctx.isHost && v.voted.length ? `<div class="btns"><button class="btn sm ghost" data-act="game:closeVote">Clôturer le vote maintenant</button></div>` : ''}
  </section>`;
}

function result(g, ctx) {
  const nm = ctx.nameOf;
  const r = g.result;
  const votes = r.votes.map((x) => `<li><b>${esc(nm(x.voter))}</b> → ${esc(nm(x.target))}</li>`).join('');
  const word = r.role === 'mrwhite' ? 'n\'avait aucun mot' : `son mot : <b>${esc(r.word)}</b>`;
  let extra = '';
  if (r.pending) {
    extra = r.canGuess
      ? `<form class="clue-form" data-form="game:guess" autocomplete="off" style="margin-top:16px">
           <input id="guess-input" name="text" type="text" maxlength="60" placeholder="Le mot des Civils est…" enterkeyhint="send">
           <button class="btn primary">Deviner</button>
         </form>`
      : `<p class="muted center" style="margin-top:14px">Mr. White réfléchit au mot des Civils…</p>
         ${ctx.isHost ? `<div class="btns" style="justify-content:center"><button class="btn sm ghost" data-act="game:skipGuess">Passer</button></div>` : ''}`;
  } else if (r.guess) {
    extra = r.guess.correct
      ? `<p class="notice" style="margin-top:14px">Mr. White a répondu « ${esc(r.guess.text)} » : <b>c'est le bon mot !</b></p>`
      : `<p class="notice" style="margin-top:14px">Mr. White ${r.guess.text ? `a répondu « ${esc(r.guess.text)} » : raté` : 'n\'a pas répondu'}.</p>`;
  }
  let next = '';
  if (!r.pending) {
    next = ctx.isHost
      ? `<div class="btns" style="justify-content:center"><button class="btn primary" data-act="game:continue">${r.next === 'end' ? 'Voir le résultat' : 'Manche suivante'}</button></div>`
      : `<p class="muted center" style="margin-top:14px">En attente de l'hôte…</p>`;
  }
  return `<section class="panel">
    <div class="reveal">
      <div class="who">${esc(nm(r.id))}</div>
      <p class="was">était ${tag(r.role)} · ${word}</p>
      ${r.random ? '<p class="small muted">Égalité persistante : tirage au sort.</p>' : ''}
    </div>
    <ul class="tally">${votes}</ul>
    ${extra}${next}
  </section>`;
}

function end(g, ctx) {
  const nm = ctx.nameOf;
  const e = g.end;
  const civ = e.winner.side === 'civilians';
  const why = civ
    ? 'Tous les imposteurs ont été démasqués.'
    : e.winner.reason === 'guess'
      ? 'Mr. White a deviné le mot des Civils !'
      : 'Les imposteurs sont aussi nombreux que les Civils.';
  const rows = e.roles
    .map((r) => {
      const p = g.players.find((x) => x.id === r.id);
      return `<tr><td>${p && p.left ? '<span class="muted">(parti)</span> ' : ''}${esc(nm(r.id))}${r.id === ctx.me.id ? ' <span class="tag dim">toi</span>' : ''}</td><td>${tag(r.role)}</td><td>${r.word ? esc(r.word) : '—'}</td></tr>`;
    })
    .join('');
  const hasU = g.composition.undercover > 0;
  return `<section class="panel">
    <div class="win"><h2 class="${civ ? 'civilians' : 'impostors'}">${civ ? 'Les Civils gagnent' : 'Les imposteurs gagnent'}</h2><p>${why}</p></div>
    <div class="words">
      <div class="wordcard"><span class="lbl">Mot des Civils</span><span class="word">${esc(e.civilWord)}</span></div>
      <div class="wordcard"><span class="lbl">${hasU ? 'Mot des Undercover' : 'Mot des Undercover (aucun)'}</span><span class="word">${esc(e.undercoverWord)}</span></div>
    </div>
    <hr class="sep">
    <table class="roles">${rows}</table>
    ${ctx.isHost
      ? `<div class="btns"><button class="btn primary" data-act="game:replay">Rejouer</button><button class="btn" data-act="game:lobby">Retour au salon</button></div>`
      : `<p class="muted center" style="margin-top:14px">L'hôte peut relancer une partie.</p>`}
  </section>`;
}
