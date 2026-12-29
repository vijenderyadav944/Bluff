/* =============================================================================
 *  BLUFF — front-end controller (Vanilla JS)
 *  Talks to the server over Socket.IO. Renders ONLY what the server sends.
 *  The client holds no secret state: it never knows opponents' cards or the
 *  face-down pile — it just draws counts and the declared rank.
 *  Made by Vijender
 * ===========================================================================*/

const socket = io();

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

/* avatar initial from a name ----------------------------------------------*/
const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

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
  socket.emit('createRoom', { username, deckSize: selectedDeck });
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
  socket.emit('joinRoom', { roomId, username });
}

// Prefill from an invite link (?room=CODE) and the last-used name.
const urlRoom = new URLSearchParams(location.search).get('room');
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
$('btn-leave').addEventListener('click', () => {
  location.href = '/'; // drop the ?room= so we land cleanly on the home screen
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
  $('lobby-code').textContent = state.roomId;
  $('game-room').textContent = state.roomId;
  $('lobby-deck').textContent = `${state.deckSize} cards`;
  $('lobby-count').textContent = state.players.length;

  const seats = $('lobby-seats');
  seats.innerHTML = '';
  state.players.forEach((p) => {
    const div = document.createElement('div');
    div.className = 'seat';
    div.innerHTML = `
      <span class="seat__avatar">${initial(p.name)}</span>
      <span>
        <span class="seat__name">${escapeHtml(p.name)}${p.id === myUid ? ' (you)' : ''}</span><br>
        <span class="seat__tag">${p.isHost ? 'Host ♛' : 'Player'}</span>
      </span>`;
    seats.appendChild(div);
  });
  for (let i = state.players.length; i < 6; i++) {
    const div = document.createElement('div');
    div.className = 'seat seat--empty';
    div.textContent = 'open seat';
    seats.appendChild(div);
  }

  const iAmHost = state.hostId === myUid;
  const enough = state.players.length >= 3 && state.players.length <= 6;
  $('btn-start').hidden = !iAmHost;
  $('btn-start').disabled = !(iAmHost && enough);
  $('host-note').textContent = iAmHost
    ? enough
      ? 'You are the host. Start when everyone is seated.'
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
function cardEl(card, opts = {}) {
  const el = document.createElement(opts.button ? 'button' : 'div');
  el.className = 'card' + (RED_SUITS.has(card.suit) ? ' is-red' : '');
  el.innerHTML = `
    <span class="card__corner card__corner--tl">${card.rank}<small>${card.suit}</small></span>
    <span class="card__pip">${card.suit}</span>
    <span class="card__corner card__corner--br">${card.rank}<small>${card.suit}</small></span>`;
  return el;
}

function renderGame() {
  const you = state.you;
  const myTurn = state.currentTurnId === myUid && !state.finished;
  $('game-room').textContent = state.roomId;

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
        <span class="host-pause__txt">⏸ <b>${escapeHtml(p.name)}</b> left the table — they can rejoin with the same name${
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
  const opp = $('opponents');
  opp.innerHTML = '';
  state.players
    .filter((p) => p.id !== myUid)
    .forEach((p) => {
      const div = document.createElement('div');
      div.className =
        'opp' +
        (p.isTurn ? ' is-turn' : '') +
        (p.isHost ? ' is-host' : '') +
        (p.finished ? ' is-out' : '') +
        (!p.connected ? ' is-off' : '');
      div.dataset.id = p.id; // lets the bluff animation fly cards to this seat
      const fan = Array.from({ length: Math.min(p.cardCount, 7) }).map(() => '<i></i>').join('');
      div.innerHTML = `
        ${p.isTurn ? '<span class="opp__turnchip">their turn</span>' : ''}
        <span class="opp__avatar">${initial(p.name)}</span>
        <span class="opp__name">${escapeHtml(p.name)}</span>
        <span class="opp__cards">${p.cardCount} card${p.cardCount === 1 ? '' : 's'}${
        !p.connected ? ' · away' : ''
      }</span>
        <span class="opp__fan">${fan}</span>`;
      opp.appendChild(div);
    });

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
    stack.appendChild(b);
  }
  $('pile-count').textContent = state.pileCount;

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
      banner.textContent = state.leading ? '● Your turn — lead the round' : '● Your turn';
      banner.classList.add('is-you');
    } else {
      banner.textContent = turnPlayer ? `Waiting on ${turnPlayer.name}…` : 'Waiting…';
      banner.classList.remove('is-you');
    }
  }

  /* --- my own area ----------------------------------------------------- */
  const me = state.players.find((p) => p.id === myUid);
  $('me-name').textContent = (me ? me.name : 'You') + ' (you)';
  $('me-cardcount').textContent = you.hand.length;

  // drop selections that no longer exist (hand changed since last render)
  for (const idx of [...selected]) if (idx >= you.hand.length) selected.delete(idx);

  const hand = $('hand');
  drag = null;
  hand.innerHTML = '';
  // render in the chosen sort order, but tag each card with its REAL index
  sortedHandIndices(you.hand).forEach((origIndex) => {
    const card = you.hand[origIndex];
    const el = cardEl(card, { button: true });
    el.disabled = !myTurn;
    el.dataset.index = origIndex;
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
  const canBluff = myTurn && !state.leading && !!state.lastPlay && state.lastPlay.playerId !== myUid;
  $('btn-pass').disabled = !canPass;
  $('btn-bluff').disabled = !canBluff;

  renderLog();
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
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, select };
  setCardSelected(card, select);
});

function sweepCards(e) {
  if (drag?.id !== e.pointerId) return;
  // Sample between events so fast swipes don't skip narrow cards.
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  const steps = Math.ceil(Math.hypot(dx, dy) / 16);
  for (let n = 1; n <= steps; n++) {
    const hit = document.elementFromPoint(drag.x + dx * n / steps, drag.y + dy * n / steps);
    const card = hit?.closest('.card');
    if (card && handArea.contains(card)) setCardSelected(card, drag.select);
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
  // keep a shareable URL in the address bar so a refresh keeps the room code
  history.replaceState(null, '', `/?room=${roomId}`);
});

// the one event that drives the whole UI
socket.on('gameState', (payload) => {
  state = payload;
  if (state.you && state.you.id) myUid = state.you.id; // stay correct after reconnect
  if (state.phase === 'lobby') {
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
socket.on('notice', ({ message }) => toast(message, 'info'));

// PUBLIC reveal when someone calls Bluff. Shown to everyone EXCEPT the player
// who has to collect — they get the detailed `pilePickup` view instead.
socket.on('bluffReveal', (r) => {
  if (r.penaltyId === myUid) return; // I'm the collector → detailed modal handles it

  $('reveal-head').innerHTML = `${escapeHtml(r.challengerName)} doubts ${escapeHtml(
    r.accusedName
  )}'s claim of <b>${r.claimedRank}s</b>…`;

  const wrap = $('reveal-cards');
  wrap.innerHTML = '';
  r.revealedCards.forEach((c) => wrap.appendChild(cardEl(c)));

  const verdict = $('reveal-verdict');
  if (r.wasBluff) {
    verdict.textContent = 'BLUFF! 🎭';
    verdict.className = 'reveal__verdict is-lie';
  } else {
    verdict.textContent = 'The truth! ✓';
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
  }, 2300);
});

// Animate a little stack of cards flying from centre screen to a seat. For any
// viewer, the collector is always an opponent, so we target their seat tile.
function flyCardsToSeat(seatId, count) {
  const seat = document.querySelector(`.opp[data-id="${seatId}"]`);
  if (!seat) return;
  const rect = seat.getBoundingClientRect();
  const fly = document.createElement('div');
  fly.className = 'fly-cards';
  fly.style.left = '50%';
  fly.style.top = '46%';
  const n = Math.min(count, 6);
  for (let i = 0; i < n; i++) {
    const b = document.createElement('div');
    b.className = 'fly-card';
    b.style.transform = `translate(${i * 5}px, ${-i * 4}px) rotate(${(i - n / 2) * 4}deg)`;
    fly.appendChild(b);
  }
  document.body.appendChild(fly);
  requestAnimationFrame(() => {
    fly.style.left = `${rect.left + rect.width / 2}px`;
    fly.style.top = `${rect.top + rect.height / 2}px`;
    fly.style.transform = 'translate(-50%, -50%) scale(0.35)';
    fly.style.opacity = '0';
  });
  setTimeout(() => fly.remove(), 950);
}

// PRIVATE: only the collector receives this — a two-row breakdown of the pile
// they just took, which stays open until THEY close it (they may want time).
socket.on('pilePickup', (p) => {
  $('pickup-head').innerHTML = p.wasBluff
    ? `Caught! Not all of them were ${p.claimedRank}s — you collect <b>${p.totalCount}</b> card${
        p.totalCount === 1 ? '' : 's'
      }.`
    : `It was the truth — all ${p.claimedRank}s. Your call was wrong, so you collect <b>${p.totalCount}</b> card${
        p.totalCount === 1 ? '' : 's'
      }.`;

  $('pickup-top-label').textContent = `Checked — the ${p.lastPlayCards.length} card(s) claimed as ${p.claimedRank}s`;
  const top = $('pickup-top');
  top.innerHTML = '';
  p.lastPlayCards.forEach((c) => top.appendChild(cardEl(c)));

  const bottom = $('pickup-bottom');
  bottom.innerHTML = '';
  p.restCards.forEach((c) => bottom.appendChild(cardEl(c)));
  // hide the bottom section entirely if the challenged play WAS the whole pile
  $('pickup-rest-section').hidden = p.restCards.length === 0;

  $('pickup-overlay').hidden = false;
});
$('pickup-close').addEventListener('click', () => ($('pickup-overlay').hidden = true));

// game over
socket.on('gameOver', ({ winnerName }) => {
  $('over-name').textContent = winnerName;
  const iAmHost = state && state.hostId === myUid;
  $('btn-again').hidden = !iAmHost;
  $('over-wait').hidden = iAmHost;
  $('over-overlay').hidden = false;
});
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
