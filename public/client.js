/* =============================================================================
 *  BLUFF — front-end controller (Vanilla JS)
 *  Talks to the server over Socket.IO. Renders ONLY what the server sends.
 *  The client holds no secret state: it never knows opponents' cards or the
 *  face-down pile — it just draws counts and the declared rank.
 *  Made by Vijender
 * ===========================================================================*/

const practice = new URLSearchParams(location.search).get('practice') === '1';
const socket = window.io?.({ query: { practice: practice ? '1' : '0' } }) ?? {
  on() {},
  emit() { toast('Open Bluff through its game server to play.'); },
};
socket.on('previewUpdate', file => {
  if (file.endsWith('.css')) {
    for (const sheet of document.querySelectorAll('link[rel=stylesheet]')) sheet.href = sheet.href.split('?')[0] + '?v=' + Date.now();
  }
  else if (!state) location.reload();
});

/* ----- local view state (presentation only) ------------------------------*/
let myUid = null;           // my STABLE player id (from roomJoined / gameState)
let state = null;           // latest gameState payload from the server
let selectedDeck = 52;      // home: chosen deck size
let handSort = 'rank';      // how to arrange my own hand: rank | count | dealt
const selected = new Set(); // ORIGINAL hand indices I've selected to play
let drag = null;            // active pointer and selection mode for this hand

const RED_SUITS = new Set(['♥', '♦']);
const SUIT_ORDER = { '♠': 0, '♥': 1, '♦': 2, '♣': 3 };

/* ----- tiny DOM helpers --------------------------------------------------*/
const $ = (id) => document.getElementById(id);

function showScreen(name) {
  ['home', 'lobby', 'game'].forEach((s) => {
    $(`screen-${s}`).hidden = s !== name;
  });
  if (name === 'game' && document.body.dataset.screen === 'lobby') $('toast').hidden = true;
  document.body.dataset.screen = name;
}

/* toast — `kind` is 'error' (default, red) or 'info' (neutral) -------------*/
let toastTimer = null;
function toast(msg, kind = 'error') {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('is-info', kind === 'info');
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('is-show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-show');
    setTimeout(() => (el.hidden = true), 250);
  }, 2600);
}

/* remember the player's name so refresh/rejoin is one tap ------------------*/
function rememberName(name) {
  try { localStorage.setItem('bluff_name', name); } catch (_) {}
}

/* =============================================================================
 *  HOME SCREEN
 * ===========================================================================*/

// deck-size segmented control (scoped to the home control only)
const deckSeg = document.querySelector('.seg[role="radiogroup"]');
deckSeg.querySelectorAll('.seg__btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    deckSeg.querySelectorAll('.seg__btn').forEach((b) => {
      b.classList.remove('is-active');
      b.setAttribute('aria-checked', 'false');
    });
    btn.classList.add('is-active');
    btn.setAttribute('aria-checked', 'true');
    selectedDeck = Number(btn.dataset.deck);
  });
});

$('btn-create').addEventListener('click', () => {
  const username = $('create-name').value.trim();
  if (!username) return toast('Enter a name first.');
  rememberName(username);
  socket.emit('createRoom', { username, deckSize: selectedDeck, character });
});

$('btn-join').addEventListener('click', joinFromInputs);
$('join-code').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinFromInputs();
});
function joinFromInputs() {
  const username = $('join-name').value.trim();
  const roomId = $('join-code').value.trim().toUpperCase();
  if (!username) return toast('Enter a name first.');
  if (roomId.length < 4) return toast('Enter the 4-letter room code.');
  rememberName(username);
  socket.emit('joinRoom', { roomId, username, character });
}

// Prefill from an invite link (?room=CODE) and the last-used name.
const urlRoom = streamMode.invite;
if (urlRoom) {
  $('join-code').value = urlRoom.toUpperCase().slice(0, 4);
  setTimeout(() => $('join-name').focus(), 150);
}
try {
  const saved = localStorage.getItem('bluff_name');
  if (saved) {
    $('create-name').value = saved;
    $('join-name').value = saved;
  }
} catch (_) {}

/* =============================================================================
 *  LOBBY SCREEN
 * ===========================================================================*/
$('btn-start').addEventListener('click', () => socket.emit('startGame'));
// Keep the lobby and in-game settings on the same list of durations.
const lobbyTimer = $('turn-seconds');
const gameTimer = $('game-turn-seconds');
gameTimer.replaceChildren(...Array.from(lobbyTimer.options, option => option.cloneNode(true)));
for (const timer of [lobbyTimer, gameTimer]) {
  timer.addEventListener('change', () => socket.emit('setTurnTimer', Number(timer.value)));
}
function confirmLeaving(e) {
  if (!state || state.finished) return;
  e.preventDefault();
  e.returnValue = true;
}
window.addEventListener('beforeunload', confirmLeaving);

$('btn-leave').addEventListener('click', () => {
  window.removeEventListener('beforeunload', confirmLeaving);
  location.href = practice ? '/?practice=1' : '/'; // drop the ?room= so we land cleanly on the home screen
});

$('btn-copy-code').addEventListener('click', () => copy(state?.roomId || '', 'Room code copied!'));
$('btn-copy-link').addEventListener('click', () =>
  copy(`${location.origin}/?room=${state?.roomId || ''}`, 'Invite link copied!')
);
function copy(text, okMsg) {
  navigator.clipboard?.writeText(text).then(
    () => {
      $('copy-hint').textContent = okMsg;
      setTimeout(() => ($('copy-hint').textContent = ''), 2000);
    },
    () => toast('Copy failed — select it manually.')
  );
}

function renderLobby() {
  $('lobby-code').textContent = streamMode.enabled ? 'Hidden' : state.roomId;
  $('game-room').textContent = streamMode.enabled ? 'Hidden' : state.roomId;
  $('lobby-deck').textContent = `${state.deckSize} cards`;
  $('lobby-count').textContent = state.players.length;

  const seats = $('lobby-seats');
  seats.innerHTML = '';
  state.players.forEach((p) => {
    const div = document.createElement('div');
    div.className = 'seat';
    div.style.setProperty('--delay', -(p.character % 7) + 's');
    div.innerHTML = `
      ${p.character === null ? '<div class="choosing">Choosing…</div>' : '<img class="seat__avatar" alt="' + cast[p.character] + '" src="art/seat' + p.character + '.webp">'}
      <span>
        <span class="seat__name">${escapeHtml(p.name)}${p.id === myUid ? ' (you)' : ''}</span><br>
        <span class="seat__tag">${p.isHost ? 'Host' : 'Player'}</span>
      </span>`;
    seats.appendChild(div);
  });
  for (let i = state.players.length; i < 6; i++) {
    const div = document.createElement('div');
    div.className = 'seat seat--empty';
    div.textContent = 'Open seat';
    seats.appendChild(div);
  }

  window.animateLounge?.(seats);
  window.world3D?.prepareCast(state.players).catch(console.error);
  const iAmHost = state.hostId === myUid;
  lobbyTimer.value = String(state.turnSeconds);
  lobbyTimer.disabled = !iAmHost;
  $('timer-note').hidden = !state.turnSeconds;
  const enough = state.players.length >= 3 && state.players.length <= 6;
  $('btn-start').hidden = !iAmHost;
  const pending = state.players.filter(p => p.character === null);
  const mine = state.players.find(p => p.id === myUid);
  $('lobby-characters').hidden = mine.character !== null;
  pickCharacters(true);
  $('change-character').hidden = mine.character === null;
  $('change-character').textContent = 'Release ' + cast[mine.character];
  $('change-character').onclick = () => socket.emit('chooseCharacter', null);
  $('btn-start').disabled = !iAmHost || !enough || pending.length > 0;
  if (pending.length) {
    $('host-note').textContent = mine.character === null ? 'Choose an available character to take your seat.' :
      'Waiting for ' + pending.map(p => p.name).join(', ') + ' to choose a character.';
    return;
  }
  $('host-note').textContent = iAmHost
    ? enough
      ? 'Start when everyone is seated. You can change the timer in Table log during play.'
      : `You are the host. ${Math.max(0, 3 - state.players.length)} more player(s) needed.`
    : 'Waiting for the host to start the game…';
}

/* =============================================================================
 *  GAME SCREEN
 * ===========================================================================*/

// arrange-hand segmented control
const sortSeg = $('sort-seg');
sortSeg.querySelectorAll('.seg__btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    sortSeg.querySelectorAll('.seg__btn').forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    handSort = btn.dataset.sort;
    if (state) renderGame();
  });
});

// Return ORIGINAL hand indices in the chosen display order. The cards never
// move on the server — we only reorder how they're shown, and each card keeps
// its real index so selections still map to the right server-side card.
function sortedHandIndices(hand) {
  const order = state.ranks || RANKS_FALLBACK;
  const rpos = (r) => order.indexOf(r);
  const idx = hand.map((_, i) => i);
  if (handSort === 'dealt') return idx;

  if (handSort === 'rank') {
    // same ranks grouped together, in rank order (A → K), then by suit
    return idx.sort(
      (a, b) => rpos(hand[a].rank) - rpos(hand[b].rank) || SUIT_ORDER[hand[a].suit] - SUIT_ORDER[hand[b].suit]
    );
  }

  // 'count' — the ranks you hold the MOST of come first (handy for bluffing):
  // sort by group size (desc), then rank order, then suit.
  const counts = {};
  hand.forEach((c) => (counts[c.rank] = (counts[c.rank] || 0) + 1));
  return idx.sort(
    (a, b) =>
      counts[hand[b].rank] - counts[hand[a].rank] ||
      rpos(hand[a].rank) - rpos(hand[b].rank) ||
      SUIT_ORDER[hand[a].suit] - SUIT_ORDER[hand[b].suit]
  );
}
const RANKS_FALLBACK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

// build a face-up card element (used for own hand + reveal overlay)
function rankName(rank) {
  return ({ A: 'aces', K: 'kings', Q: 'queens', J: 'jacks' })[rank] || rank + 's';
}

function cardEl(card, opts = {}) {
  const el = document.createElement(opts.button ? 'button' : 'div');
  el.className = 'card' + (RED_SUITS.has(card.suit) ? ' is-red' : '');
  el.innerHTML = `
    <span class="card__corner card__corner--tl">${card.rank}<small>${card.suit}</small></span>
    <span class="card__pip">${card.suit}</span>
    <span class="card__corner card__corner--br">${card.rank}<small>${card.suit}</small></span>`;
  return el;
}

function placeLabel(place) {
  return place + (['', 'st', 'nd', 'rd'][place] || 'th');
}

// Count down from server time to avoid depending on the player's wall clock.
// Repainting the hand or changing camera must never restart the countdown.
let clockTick;
function syncTurnClock(payload) {
  clearInterval(clockTick);
  const clock = $('turn-clock');
  clock.hidden = !payload.turnDeadline;
  $('pickup-clock').textContent = '';
  if (clock.hidden) return;
  const end = performance.now() + payload.turnDeadline - payload.serverTime;
  function tick() {
    const seconds = Math.max(0, Math.ceil((end - performance.now()) / 1000));
    const label = seconds + 's';
    if (clock.textContent !== label) clock.textContent = label;
    clock.classList.toggle('urgent', seconds <= 5);
    if (!$('pickup-overlay').hidden && payload.you.isTurn) {
      $('pickup-clock').textContent = 'Your turn passes in ' + label + '.';
    }
    if (!seconds) clearInterval(clockTick);
  }
  clockTick = setInterval(tick, 200);
  tick();
}

function renderGame() {
  const you = state.you;
  const myTurn = state.currentTurnId === myUid && !state.finished;
  $('game-room').textContent = streamMode.enabled ? 'Hidden' : state.roomId;

  /* --- "someone left" banner: host can wait or remove them ------------- */
  const away = state.players.filter((p) => !p.connected);
  const hp = $('host-pause');
  if (away.length && !state.finished) {
    const iAmHost = state.hostId === myUid;
    hp.hidden = false;
    hp.innerHTML = away
      .map(
        (p) => `
      <div class="host-pause__row">
        <span class="host-pause__txt"><b>${escapeHtml(p.name)}</b> left the table — they can rejoin with the same name${
          iAmHost ? ', or you can remove them and play on.' : '.'
        }</span>
        ${iAmHost ? `<button class="btn btn--small btn--ruby" data-remove="${p.id}">Remove &amp; continue</button>` : ''}
      </div>`
      )
      .join('');
    hp.querySelectorAll('[data-remove]').forEach((b) =>
      b.addEventListener('click', () => socket.emit('removePlayer', { uid: b.dataset.remove }))
    );
  } else {
    hp.hidden = true;
    hp.innerHTML = '';
  }

  /* --- opponents (everyone who isn't me), seated around the top --------- */
  renderPlayers();

  /* --- centre pile + declared rank ------------------------------------- */
  const pile = $('pile');
  pile.classList.toggle('is-empty', state.pileCount === 0);
  const stack = $('pile-stack');
  stack.innerHTML = '';
  const shown = Math.min(state.pileCount, 5);
  for (let i = 0; i < shown; i++) {
    const b = document.createElement('div');
    b.className = 'back';
    b.style.transform = `translate(-50%,-50%) translate(${(i - shown / 2) * 3}px, ${-i * 2}px) rotate(${
      (i - shown / 2) * 2
    }deg)`;
    if (lastThrow && i >= shown - lastThrow.count) {
      const wait = lastThrow.arrival - performance.now();
      if (wait > 0) animate(b, [{ opacity: 0 }, { opacity: 1 }], 50, { delay: wait, fill: 'backwards' });
    }
    stack.appendChild(b);
  }
  $('pile-count').textContent = state.pileCount;
  lastThrow = null;

  const claim = $('claim-label');
  if (state.currentRank) {
    const lp = state.lastPlay;
    claim.innerHTML = lp
      ? `${escapeHtml(lp.playerName)} claims <b>${lp.count}×&nbsp;${state.currentRank}s</b>`
      : `Round rank: <b>${state.currentRank}s</b>`;
  } else {
    claim.textContent = state.finished ? 'Game over' : 'New round — leader picks a rank';
  }

  const banner = $('turn-banner');
  if (state.finished) {
    banner.textContent = `${state.winnerName} wins`;
    banner.classList.remove('is-you');
  } else {
    const turnPlayer = state.players.find((p) => p.id === state.currentTurnId);
    if (myTurn) {
      banner.textContent = state.leading ? 'Your turn — lead the round' : 'Your turn';
      banner.classList.add('is-you');
    } else {
      banner.textContent = turnPlayer ? `Waiting on ${turnPlayer.name}…` : 'Paused — waiting for players';
      banner.classList.remove('is-you');
    }
  }

  /* --- my own area ----------------------------------------------------- */
  const me = state.players.find((p) => p.id === myUid);
  $('me-name').textContent = (me ? me.name : 'You') + ' (you)';
  const place = state.standings.findIndex(entry => entry.id === myUid) + 1;
  $('me-cardcount').textContent = place ? placeLabel(place) : you.hand.length + ' cards';
  const watching = !!place && !state.finished;
  $('spectating').hidden = !watching;
  $('spectating').textContent = watching ? `You finished ${placeLabel(place)} · Watching the table` : '';
  for (const el of document.querySelectorAll('.me .controls, .me .hand-tools, #hand')) el.hidden = watching;

  // drop selections that no longer exist (hand changed since last render)
  for (const idx of [...selected]) if (idx >= you.hand.length) selected.delete(idx);

  const hand = $('hand');
  drag = null;
  hand.innerHTML = '';
  hand.dataset.size = you.hand.length > 24 ? 'large' : you.hand.length > 14 ? 'medium' : 'small';
  // render in the chosen sort order, but tag each card with its REAL index
  sortedHandIndices(you.hand).forEach((origIndex, pos) => {
    const card = you.hand[origIndex];
    const el = cardEl(card, { button: true });
    el.disabled = !myTurn;
    el.type = 'button';
    el.setAttribute('aria-label', card.rank + ' ' + card.suit);
    el.dataset.index = origIndex;
    const spread = (2 * pos + 1 - you.hand.length) / you.hand.length;
    el.style.setProperty('--tilt', spread * 7 + 'deg');
    el.style.setProperty('--drop', spread * spread * 19 + 'px');
    if (selected.has(origIndex)) el.classList.add('is-selected');
    el.setAttribute('aria-pressed', selected.has(origIndex));
    el.addEventListener('click', (e) => {
      // Keyboard and assistive clicks have no pointerdown.
      if (e.detail === 0) setCardSelected(el, !selected.has(origIndex));
    });
    hand.appendChild(el);
  });

  /* --- rank selector (only meaningful when leading) -------------------- */
  const sel = $('rank-select');
  if (sel.options.length === 0 && state.ranks) {
    state.ranks.forEach((r) => {
      const o = document.createElement('option');
      o.value = r;
      o.textContent = r;
      sel.appendChild(o);
    });
  }
  if (state.leading && myTurn) {
    sel.disabled = false;
  } else {
    sel.disabled = true;
    if (state.currentRank) sel.value = state.currentRank;
  }

  /* --- controls: enabled strictly when legal --------------------------- */
  updateSelectionControls();
  const canPass = myTurn && !state.leading;
  const canBluff = myTurn && state.lastPlay?.challengeable && state.lastPlay.playerId !== myUid;
  $('btn-pass').disabled = !canPass;
  $('btn-bluff').disabled = !canBluff;

  renderLog();
  renderResults();
}

function updateSelectionControls() {
  const pill = $('selected-pill');
  pill.hidden = selected.size === 0;
  pill.textContent = `${selected.size} selected`;
  $('btn-play').disabled = !state.you.isTurn || state.finished ||
    selected.size === 0 || selected.size > state.maxCardsPerPlay;
}

// Keep the hand in place while dragging so focus and pointer capture survive.
function setCardSelected(card, select) {
  const i = Number(card.dataset.index);
  if (card.disabled || selected.has(i) === select) return;
  if (select) {
    if (selected.size >= state.maxCardsPerPlay) {
      if (!drag?.warned) toast(`You can play at most ${state.maxCardsPerPlay} cards.`);
      if (drag) drag.warned = true;
      return;
    }
    selected.add(i);
  } else {
    selected.delete(i);
  }
  card.classList.toggle('is-selected', select);
  card.setAttribute('aria-pressed', select);
  updateSelectionControls();
}

const handArea = $('hand');
handArea.addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.card');
  if (!card || card.disabled || drag || !e.isPrimary || e.button !== 0) return;
  handArea.setPointerCapture(e.pointerId);
  const select = !selected.has(Number(card.dataset.index));
  // Freeze hit areas for the swipe. Selected cards rise above their neighbours.
  const bounds = [...handArea.children].reverse().map(el => ({ el, rect: el.getBoundingClientRect() }));
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, select, bounds };
  setCardSelected(card, select);
});

function sweepCards(e) {
  if (drag?.id !== e.pointerId) return;
  // Sample between events so fast swipes don't skip narrow cards.
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  const steps = Math.ceil(Math.hypot(dx, dy) / 16);
  for (let n = 1; n <= steps; n++) {
    const x = drag.x + dx * n / steps;
    const y = drag.y + dy * n / steps;
    const hit = drag.bounds.find(({ rect }) => x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom);
    if (hit) setCardSelected(hit.el, drag.select);
  }
  drag.x = e.clientX;
  drag.y = e.clientY;
}
handArea.addEventListener('pointermove', sweepCards);
handArea.addEventListener('pointerup', sweepCards);
handArea.addEventListener('lostpointercapture', (e) => {
  if (drag?.id === e.pointerId) drag = null;
});

function renderLog() {
  const canSetTimer = state.hostId === myUid && !state.finished;
  $('game-timer-settings').hidden = !canSetTimer;
  gameTimer.disabled = !canSetTimer;
  gameTimer.value = String(state.turnSeconds);
  $('btn-log-toggle').title = canSetTimer ? 'Table log and turn timer' : 'Table log';
  const body = $('log-body');
  body.innerHTML = '';
  (state.log || []).forEach((line) => {
    const div = document.createElement('div');
    div.className = 'log-line';
    div.textContent = line;
    body.appendChild(div);
  });
  body.scrollTop = body.scrollHeight;
}

/* --- control buttons ------------------------------------------------------*/
$('btn-play').addEventListener('click', () => {
  if (selected.size < 1) return;
  socket.emit('playCards', { indices: [...selected], rank: $('rank-select').value });
  selected.clear();
});
$('btn-pass').addEventListener('click', () => socket.emit('pass'));
$('btn-bluff').addEventListener('click', () => socket.emit('callBluff'));

/* --- log drawer toggles ---------------------------------------------------*/
$('btn-log-toggle').addEventListener('click', () => $('logpanel').classList.add('is-open'));
$('btn-log-close').addEventListener('click', () => $('logpanel').classList.remove('is-open'));

/* =============================================================================
 *  SOCKET EVENT HANDLERS  (server -> client)
 * ===========================================================================*/

socket.on('roomJoined', ({ roomId, youUid }) => {
  myUid = youUid;
  streamMode.address(roomId);
});

// the one event that drives the whole UI
socket.on('gameState', (payload) => {
  if (state?.phase === 'game' && payload.phase === 'lobby') {
    $('pickup-overlay').hidden = true;
    $('screen-game').inert = false;
    $('reveal-overlay').hidden = true;
  }
  if (!payload.you.isTurn || payload.phase !== 'game') selected.clear();
  state = streamMode.present(payload);
  syncTurnClock(payload);
  if (state.you && state.you.id) myUid = state.you.id; // stay correct after reconnect
  if (state.phase === 'lobby') {
    window.world3D?.pause();
    showScreen('lobby');
    renderLobby();
    $('over-overlay').hidden = true;
  } else {
    showScreen('game');
    renderGame();
    if (!state.finished) $('over-overlay').hidden = true;
  }
});

// table-wide notices (joins / leaves / host changes / pauses)
socket.on('notice', ({ message }) => { if (!streamMode.privateTable) toast(message, 'info'); });

// PUBLIC reveal when someone calls Bluff. Shown to everyone EXCEPT the player
// who has to collect — they get the detailed `pilePickup` view instead.
socket.on('bluffReveal', (r) => {
  r = streamMode.reveal(r);
  if ($('gesture-menu').matches(':popover-open')) $('gesture-menu').hidePopover();
  requestAnimationFrame(() => challengeReaction(streamMode.reveal(r)));
  if (r.penaltyId === myUid) return; // I'm the collector → detailed modal handles it

  $('reveal-head').innerHTML = `${escapeHtml(r.challengerName)} doubts ${escapeHtml(
    r.accusedName
  )}'s claim of <b>${r.claimedRank}s</b>…`;

  const wrap = $('reveal-cards');
  wrap.innerHTML = '';
  r.revealedCards.forEach((c) => wrap.appendChild(cardEl(c)));

  const verdict = $('reveal-verdict');
  if (r.wasBluff) {
    verdict.textContent = 'The cards don’t match.';
    verdict.className = 'reveal__verdict is-lie';
  } else {
    verdict.textContent = 'Every card matches.';
    verdict.className = 'reveal__verdict is-truth';
  }
  $('reveal-penalty').textContent = `${r.penaltyName} picks up ${r.penaltyCount} card${
    r.penaltyCount === 1 ? '' : 's'
  }.`;

  const ov = $('reveal-overlay');
  ov.hidden = false;
  clearTimeout(ov._t);
  // hold on the verdict, then sweep the pile toward the collector's seat
  ov._t = setTimeout(() => {
    ov.hidden = true;
    flyCardsToSeat(r.penaltyId, r.penaltyCount);
    renderResults();
  }, 2300);
});

// PRIVATE: only the collector receives this — a two-row breakdown of the pile
// they just took, which stays open until THEY close it (they may want time).
socket.on('pilePickup', (p) => {
  const why = p.wasBluff
    ? 'Not all the cards were ' + rankName(p.claimedRank)
    : 'The claim was true';
  $('pickup-head').textContent = why + '. You pick up ' + p.totalCount + (p.totalCount === 1 ? ' card.' : ' cards.');

  $('pickup-top-label').textContent = 'Challenged cards';
  const top = $('pickup-top');
  top.innerHTML = '';
  p.lastPlayCards.forEach((c) => top.appendChild(cardEl(c)));

  const bottom = $('pickup-bottom');
  bottom.innerHTML = '';
  p.restCards.forEach((c) => bottom.appendChild(cardEl(c)));
  // hide the bottom section entirely if the challenged play WAS the whole pile
  $('pickup-rest-section').hidden = p.restCards.length === 0;

  $('pickup-overlay').hidden = false;
  $('screen-game').inert = true;
  $('pickup-close').focus();
  setTimeout(() => flyCardsToSeat(myUid, p.totalCount), 750);
});
$('pickup-close').addEventListener('click', () => {
  $('pickup-overlay').hidden = true;
  $('screen-game').inert = false;
  renderResults();
});

// Use the privacy-filtered state so a rejoin or host change restores results.
function renderResults() {
  if (!state?.finished || !$('pickup-overlay').hidden || !$('reveal-overlay').hidden) return;
  const winner = state.standings[0];
  $('winner-face').innerHTML = '<img alt="" src="art/player' + winner.character + '.webp">';
  $('over-name').textContent = winner.name;
  $('standings').replaceChildren(...state.standings.map((entry, i) => {
    const row = document.createElement('li');
    const rank = document.createElement('strong');
    rank.textContent = placeLabel(i + 1);
    row.append(rank, entry.name + (entry.id === myUid ? ' (you)' : ''));
    return row;
  }));
  const remaining = state.players.filter(p => !p.finished).map(p => p.name);
  $('remaining-players').textContent = remaining.length ? 'Still holding cards · ' + remaining.join(' and ') : '';
  const iAmHost = state.hostId === myUid;
  $('btn-again').hidden = !iAmHost;
  $('over-wait').hidden = iAmHost;
  $('over-overlay').hidden = false;
}
$('btn-again').addEventListener('click', () => {
  socket.emit('backToLobby');
  $('over-overlay').hidden = true;
});

socket.on('errorMsg', ({ message }) => toast(message));

/* =============================================================================
 *  UTILITIES
 * ===========================================================================*/
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

socket.on('disconnect', () => {
  if (state) toast('Connection lost. Trying to reconnect…');
});
socket.on('connect', () => {
  const me = state?.players.find(p => p.id === myUid);
  if (me) socket.emit('joinRoom', { roomId: state.roomId, username: streamMode.selfName(), character: me.character });
});
setupTable();
if (!window.io) {
  $('player-note').textContent = 'Open Bluff through its game server to play.';
  $('btn-create').disabled = $('btn-join').disabled = true;
}
