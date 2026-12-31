/* =============================================================================
 *  BLUFF  —  Real-time multiplayer "Cheat / I Doubt It" card game
 *  Backend: Node.js + Express + Socket.IO   (Server is the SOURCE OF TRUTH)
 *  Made by Vijender
 * =============================================================================
 *
 *  SECURITY MODEL (important):
 *  ---------------------------
 *  The server NEVER broadcasts the real value of a card that should be hidden.
 *  - Opponents' hands  -> clients only receive a card COUNT.
 *  - The center pile   -> clients only receive a COUNT (+ the publicly declared
 *                         rank). Real face-down values stay on the server.
 *  The only time hidden cards are revealed is when a Bluff is called: the
 *  challenged play is flipped face-up for everyone (that is the whole point of
 *  the challenge), so we deliberately include those specific cards in the
 *  `bluffReveal` event.
 *
 *  Each connected socket receives a PERSONALISED `gameState` that contains the
 *  public table info PLUS that one player's own hand under `you.hand`. Because
 *  we emit per-socket, a client can never receive another player's hand.
 *
 *  PLAYER IDENTITY (so refresh / rejoin works):
 *  --------------------------------------------
 *  Every player has a STABLE `uid` that never changes for the life of the room,
 *  plus a `socketId` that points at their *current* live connection (and is
 *  null while they are disconnected). All game logic references players by
 *  `uid`; only the network layer (io.to / turn checks) uses the socketId. When
 *  a player refreshes and rejoins with the same name + room code, we reattach
 *  their new socket to the existing seat — restoring their hand and position.
 * ===========================================================================*/

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const compression = require('compression');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve the front-end (also auto-serves the Socket.IO client at
// /socket.io/socket.io.js, so the browser needs no external CDN).
// The renderer is mostly text, so compression cuts its download by about 75%.
app.use(compression());
// Files in /bar carry a content hash in their name and never change. Only the list does.
app.use('/bar', express.static(path.join(__dirname, 'public/bar'), {
  setHeaders(res, file) {
    if (!file.endsWith('manifest.js')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  },
}));
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const preview = process.env.BLUFF_PREVIEW === '1';
if (preview) require('./preview')(io, PORT);
server.listen(PORT, preview ? '127.0.0.1' : undefined, () => {
  console.log(`\n  ♠ ♥ ♦ ♣  BLUFF server running  →  http://localhost:${PORT}\n`);
});

/* =============================================================================
 *  CARD / DECK HELPERS
 * ===========================================================================*/

// 13 ranks, low-to-high is not important for Bluff (no trick-taking).
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];

const CHARACTERS = Array.from({ length: 13 }, (_, index) => index);
const GESTURES = ['point', 'up', 'down', 'peace', 'finger'];

function newSeat(uid, socketId, name, choice, players = []) {
  const free = CHARACTERS.filter(id => !players.some(p => p.character === id));
  const character = choice === undefined ? free[0] : free.includes(choice) ? choice : null;
  return { uid, socketId, name, character, anger: 0, hand: [], connected: true, finished: false };
}

// A card is a small object: { rank: '9', suit: '♠' }.
// With a 104-card (2-deck) game there will be duplicate cards — that is fine,
// Bluff has no notion of unique cards.
function buildDeck(deckSize) {
  const copies = deckSize === 104 ? 2 : 1; // 52 = one deck, 104 = two decks
  const deck = [];
  for (let c = 0; c < copies; c++) {
    for (const rank of RANKS) {
      for (const suit of SUITS) {
        deck.push({ rank, suit });
      }
    }
  }
  return deck;
}

// Fisher–Yates shuffle (unbiased, in place).
function shuffle(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Human-friendly label for a declared rank, e.g. "9s", "Ks", "As".
function rankLabel(rank) {
  return `${rank}s`;
}

/* =============================================================================
 *  ROOM REGISTRY  +  STATE SHAPE
 * ---------------------------------------------------------------------------
 *  rooms[roomId] = {
 *    id            : string  (short share code, e.g. "K7Q2")
 *    hostUid       : uid of the host
 *    deckSize      : 52 | 104
 *    maxCardsPerPlay: 4 | 8 (number of cards of one rank)
 *    started       : bool   (false = still in lobby)
 *    finished      : bool   (no more places to award)
 *    standings     : confirmed finishes in order, retained if a seat leaves
 *    turnSeconds   : seconds per turn, 0 for untimed play
 *    winnerName    : string | null
 *
 *    players: [{
 *      uid       : stable internal id (survives reconnects)
 *      socketId  : current live socket id, or null when disconnected
 *      name      : string
 *      hand      : Card[]     (HIDDEN from everyone except this player)
 *      connected : bool
 *      finished  : bool       (true once this player has emptied their hand)
 *    }]
 *
 *    // --- turn / round bookkeeping ---
 *    turnIndex     : index into players[] of whose turn it is
 *    currentRank   : the rank every follow-up play must claim this round.
 *                    null  => the current player is LEADING a fresh round and
 *                             may choose any rank (and MUST play, can't pass).
 *    pile          : Card[]  (face-down centre pile — REAL values, server only)
 *    lastPlay      : {       (the immediately-previous play; the only thing the
 *                     playerUid, playerName, count, claimedRank,
 *                     cards: Card[],       // the actual cards that were laid
 *                     emptiedHand: bool    // did that play empty their hand?
 *                    } | null
 *    passesInARow  : number  (consecutive passes; used to clear the pile)
 *    log           : string[] (human-readable action history)
 *  }
 * ===========================================================================*/

const rooms = {};
const TURN_SECONDS = [0, 10, 15, 20, 30, 45, 60];

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no easily-confused chars
  let id;
  do {
    id = '';
    for (let i = 0; i < 4; i++) id += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms[id]);
  return id;
}

// Look-ups: by live socket (network layer) and by stable uid (game logic).
function getPlayerBySocket(room, socketId) {
  return room.players.find((p) => p.socketId === socketId);
}
function getPlayerByUid(room, uid) {
  return room.players.find((p) => p.uid === uid);
}

// "Active" = still in the game and able to take a turn right now.
function activePlayers(room) {
  return room.players.filter((p) => p.connected && !p.finished && p.hand.length > 0);
}

// Push a line into the room log (kept bounded so it never grows forever).
function log(room, message) {
  room.log.push(message);
  if (room.log.length > 200) room.log.shift();
}

// Broadcast a transient "notice" to everyone in the room (rendered as a toast
// on the client). Used for joins / leaves / host changes / pauses, so players
// are always told when something changes at the table.
function notify(room, message) {
  io.to(room.id).emit('notice', { message });
}

/* =============================================================================
 *  TURN ADVANCEMENT  (heavily commented per request)
 * ---------------------------------------------------------------------------
 *  Turns move "clockwise" = forward through the players[] array, wrapping
 *  around. We always SKIP players who:
 *    - are disconnected,
 *    - have already finished (emptied their hand), or
 *    - have 0 cards.
 *  Returns the next active index, or -1 if nobody can act.
 * ===========================================================================*/
function nextActiveIndex(room, fromIndex) {
  const n = room.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    const p = room.players[idx];
    if (p.connected && !p.finished && p.hand.length > 0) return idx;
  }
  return -1;
}

/* =============================================================================
 *  PUBLIC STATE  (what each client is allowed to see)
 * ---------------------------------------------------------------------------
 *  We build the shared "table" view, then emit it PER-SOCKET so we can attach
 *  each player's own hand. This is the single choke-point that guarantees
 *  hidden information stays hidden. Public ids are UIDs (stable), so the client
 *  can reliably recognise "me" even across a reconnect.
 * ===========================================================================*/
function currentPlayer(room) {
  if (!room.started || room.finished || room.practicePaused) return null;
  // A connected player awaiting a challenge still counts as a competitor.
  if (room.players.filter(p => p.connected && !p.finished).length < 2) return null;
  const player = room.players[room.turnIndex];
  return player?.connected && !player.finished && player.hand.length ? player : null;
}

function stopClock(room) {
  clearTimeout(room.clock?.handle);
  room.clock = null;
}

function syncClock(room, player) {
  if (!player || !room.turnSeconds) return stopClock(room);
  // Rejoining, host changes and seat removal must not extend the same turn.
  if (room.clock?.uid === player.uid) return;
  stopClock(room);
  const delay = room.turnSeconds * 1000;
  const clock = { uid: player.uid, deadline: Date.now() + delay };
  room.clock = clock;
  clock.handle = setTimeout(() => {
    if (room.clock === clock && currentPlayer(room) === player) passTurn(room, player, true);
  }, delay);
  clock.handle.unref();
}

function emitState(room) {
  const current = currentPlayer(room);
  syncClock(room, current);
  const currentTurnUid = current?.uid ?? null;
  const serverTime = Date.now();

  const publicPlayers = room.players.map((p) => ({
    id: p.uid,
    name: p.name,
    character: p.character,
    anger: p.anger,
    cardCount: p.hand.length, // count only — never the cards themselves
    connected: p.connected,
    finished: p.finished,
    isHost: p.uid === room.hostUid,
    isTurn: p.uid === currentTurnUid,
  }));

  const publicLastPlay = room.lastPlay
    ? {
        playerId: room.lastPlay.playerUid,
        playerName: room.lastPlay.playerName,
        count: room.lastPlay.count,
        claimedRank: room.lastPlay.claimedRank, // declared rank IS public
        challengeable: !getPlayerByUid(room, room.lastPlay.playerUid)?.finished,
        // NOTE: we intentionally omit `cards` — those are face-down.
      }
    : null;

  // Send a tailored payload to every connected player.
  for (const p of room.players) {
    if (!p.connected || !p.socketId) continue;
    io.to(p.socketId).emit('gameState', {
      roomId: room.id,
      phase: room.started ? 'game' : 'lobby',
      finished: room.finished,
      winnerName: room.winnerName || null,
      standings: room.standings,
      turnSeconds: room.turnSeconds,
      turnDeadline: room.clock?.deadline ?? null,
      serverTime,
      deckSize: room.deckSize,
      maxCardsPerPlay: room.maxCardsPerPlay,
      hostId: room.hostUid,
      players: publicPlayers,
      currentTurnId: currentTurnUid,
      leading: room.currentRank === null, // true => current player starts a round
      currentRank: room.currentRank,
      pileCount: room.pile.length, // count only — pile values stay hidden
      lastPlay: publicLastPlay,
      log: room.log.slice(-60),
      ranks: RANKS,
      you: {
        id: p.uid,
        isHost: p.uid === room.hostUid,
        isTurn: p.uid === currentTurnUid,
        hand: p.hand, // <-- the ONLY hand this socket ever receives
      },
    });
  }
}

/* =============================================================================
 *  GAME LIFECYCLE
 * ===========================================================================*/

// Deal the whole deck round-robin so hands differ by at most one card.
// (52 cards among 5 players can't be perfectly even; round-robin is fairest.)
function dealCards(room) {
  const deck = shuffle(buildDeck(room.deckSize));
  room.players.forEach((p) => (p.hand = []));
  let i = 0;
  while (deck.length) {
    room.players[i % room.players.length].hand.push(deck.pop());
    i++;
  }
}

function startGame(room) {
  dealCards(room);
  for (const player of room.players) {
    player.anger = 0;
    player.finished = false;
  }
  room.standings = [];
  room.started = true;
  room.finished = false;
  room.winnerName = null;
  room.pile = [];
  room.currentRank = null; // first player LEADS, so no active rank yet
  room.lastPlay = null;
  room.passesInARow = 0;
  room.turnIndex = 0; // player who created/joined first leads the first round
  room.log = [];
  log(room, `The game has begun with a ${room.deckSize}-card deck. ${room.players[0].name} leads.`);
  emitState(room);
}

function finishIfReady(room) {
  // Away seats can still come back. A removal before anyone places must
  // also preserve the existing two-player game.
  if (!room.standings.length || room.players.filter(p => !p.finished).length > 2) return false;
  room.finished = true;
  emitState(room);
  io.to(room.id).emit('gameOver', { winnerName: room.winnerName, standings: room.standings });
  return true;
}

// Only the next player can challenge a final hand. A pass, a valid play,
// or a failed challenge makes the place permanent.
function confirmFinish(room) {
  if (!room.lastPlay?.emptiedHand) return false;
  const player = getPlayerByUid(room, room.lastPlay.playerUid);
  if (!player || player.finished || player.hand.length) return false;
  player.finished = true;
  room.standings.push({ id: player.uid, name: player.name, character: player.character });
  room.winnerName = room.standings[0].name;
  const message = `${player.name} finished in place #${room.standings.length}.`;
  log(room, message);
  notify(room, message);
  return finishIfReady(room);
}

function passTurn(room, player, timedOut = false) {
  stopClock(room);
  log(room, timedOut ? `${player.name} ran out of time and passed.` : `${player.name} passed.`);
  if (timedOut) notify(room, `${player.name} ran out of time and passed.`);
  if (confirmFinish(room)) return;
  if (room.lastPlay) {
    room.passesInARow++;
    // A placed player is no longer in the rotation. Every remaining
    // player gets a chance to play on that claim before the pile clears.
    const active = activePlayers(room);
    const others = active.filter(p => p.uid !== room.lastPlay.playerUid);
    if (room.passesInARow >= others.length) {
      const pileSize = room.pile.length;
      startNewRound(room, room.players.findIndex(p => p.uid === room.lastPlay.playerUid));
      log(room, `Everyone passed. The pile of ${pileSize} card(s) is cleared. ${room.players[room.turnIndex].name} starts a new round.`);
      return emitState(room);
    }
  }
  // An expired opening turn simply hands the lead on without playing a card.
  room.turnIndex = nextActiveIndex(room, room.turnIndex);
  emitState(room);
}

// Clear the centre pile and hand the lead to `leaderIndex` for a fresh round.
function startNewRound(room, leaderIndex) {
  room.pile = [];
  room.currentRank = null;
  room.lastPlay = null;
  room.passesInARow = 0;
  // If the intended leader can't act (disconnected / out), pass lead onward.
  const ok =
    leaderIndex >= 0 &&
    room.players[leaderIndex] &&
    room.players[leaderIndex].connected &&
    !room.players[leaderIndex].finished &&
    room.players[leaderIndex].hand.length > 0;
  if (!ok) leaderIndex = nextActiveIndex(room, leaderIndex < 0 ? 0 : leaderIndex);
  room.turnIndex = leaderIndex < 0 ? 0 : leaderIndex;
}

// If the host seat is empty (disconnected), hand the crown to any connected
// player so the table always has someone who can start / reset the game.
function ensureHost(room) {
  const host = getPlayerByUid(room, room.hostUid);
  if (host && host.connected) return;
  const replacement = room.players.find((p) => p.connected);
  if (replacement && replacement.uid !== room.hostUid) {
    room.hostUid = replacement.uid;
    log(room, `${replacement.name} is now the host.`);
    notify(room, `${replacement.name} is now the host.`);
  }
}

/* =============================================================================
 *  SOCKET.IO EVENT WIRING
 * ---------------------------------------------------------------------------
 *  CLIENT -> SERVER events:
 *    createRoom { username, deckSize }      host creates a room
 *    joinRoom   { roomId, username }        join a lobby OR reconnect to a seat
 *    setTurnTimer(seconds)                 host changes the lobby or live timer
 *    startGame  ()                          host deals & starts (3–6 players)
 *    playCards  { indices:[..], rank }      lay 1–4 or 1–8 cards (rank used when leading)
 *    pass       ()                          decline to play this round
 *    callBluff  ()                          doubt the immediately-previous play
 *    backToLobby()                          host returns everyone to the lobby
 *
 *  SERVER -> CLIENT events:
 *    gameState   (per-socket public table + your own hand)
 *    roomJoined  { roomId, youUid }         confirms your seat / stable id
 *    notice      { message }                table-wide toast (join/leave/host…)
 *    bluffReveal (dramatic flip of the challenged cards, for everyone)
 *    gameOver    { winnerName }
 *    errorMsg    { message }   (validation failures / illegal moves)
 * ===========================================================================*/

io.on('connection', (socket) => {
  socket.data.roomId = null;

  // Small helper to bail out with a toast-style error to just this socket.
  const fail = (message) => { socket.emit('errorMsg', { message }); };

  function actorOnTurn(room) {
    if (!room?.started || room.finished) return fail('No active game.');
    const player = getPlayerBySocket(room, socket.id);
    if (!player || currentPlayer(room) !== player) return fail('It is not your turn.');
    if (room.clock && Date.now() >= room.clock.deadline) {
      passTurn(room, player, true);
      return;
    }
    return player;
  }

  /* ---- CREATE ROOM -------------------------------------------------------*/
  socket.on('createRoom', ({ username, deckSize, character }) => {
    username = String(username || '').trim().slice(0, 16);
    if (!username) return fail('Please enter a username.');
    const size = Number(deckSize) === 104 ? 104 : 52;

    const roomId = generateRoomId();
    const uid = crypto.randomUUID();
    rooms[roomId] = {
      id: roomId,
      hostUid: uid,
      deckSize: size,
      maxCardsPerPlay: size / RANKS.length,
      started: false,
      finished: false,
      winnerName: null,
      standings: [],
      turnSeconds: 0,
      players: [
        newSeat(uid, socket.id, username, character),
      ],
      turnIndex: 0,
      currentRank: null,
      pile: [],
      lastPlay: null,
      passesInARow: 0,
      log: [],
    };

    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.emit('roomJoined', { roomId, youUid: uid });
    emitState(rooms[roomId]);
  });

  /* ---- JOIN ROOM  (new player OR reconnecting player) -------------------*/
  socket.on('joinRoom', ({ roomId, username, character }) => {
    roomId = String(roomId || '').trim().toUpperCase();
    username = String(username || '').trim().slice(0, 16);
    const room = rooms[roomId];

    if (!room) return fail('No room with that code. Check the code and try again.');
    if (!username) return fail('Please enter a username.');

    // --- RECONNECT PATH ---------------------------------------------------
    // If a seat with this name exists but is disconnected, reclaim it: attach
    // the new socket, keep the existing hand / turn position. This lets a
    // player refresh the page (or drop and come back) and resume mid-game.
    const existing = room.players.find((p) => p.name.toLowerCase() === username.toLowerCase());
    if (existing && !existing.connected) {
      existing.socketId = socket.id;
      existing.connected = true;
      if (room.practicePaused === existing.uid) room.practicePaused = null;
      if (room.started && !room.finished && !currentPlayer(room)) {
        const turn = room.players[room.turnIndex];
        if (!turn?.connected || turn.finished || !turn.hand.length) {
          room.turnIndex = nextActiveIndex(room, room.turnIndex);
        }
      }
      socket.join(roomId);
      socket.data.roomId = roomId;
      socket.emit('roomJoined', { roomId, youUid: existing.uid });
      log(room, `${existing.name} reconnected.`);
      notify(room, `${existing.name} reconnected.`);
      ensureHost(room); // (no-op if the original host is still here)
      emitState(room);
      return;
    }

    // --- NEW PLAYER PATH --------------------------------------------------
    if (existing && existing.connected) return fail('That name is taken in this room. Pick another.');
    if (room.started) return fail('That game is already in progress. Use your original name to rejoin.');
    if (room.players.length >= 6) return fail('This room is full (max 6 players).');

    const uid = crypto.randomUUID();
    room.players.push(newSeat(uid, socket.id, username, character, room.players));
    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.emit('roomJoined', { roomId, youUid: uid });
    log(room, `${username} joined the table.`);
    notify(room, `${username} joined the table.`);
    emitState(room);
  });

  socket.on('chooseCharacter', (id) => {
    const room = rooms[socket.data.roomId];
    if (!room || room.started) return;
    const player = getPlayerBySocket(room, socket.id);
    if (!player) return;
    if (id === null) {
      player.character = null;
      emitState(room);
      return;
    }
    if (!CHARACTERS.includes(id) || id === player.character) return;
    if (player.character !== null) return fail('Release your current character first.');
    if (room.players.some(p => p.character === id)) return fail('That character is taken.');
    player.character = id;
    emitState(room);
  });

  socket.on('gesture', (data) => {
    const room = rooms[socket.data.roomId];
    if (!room?.started || room.finished || !GESTURES.includes(data?.kind)) return;
    const player = getPlayerBySocket(room, socket.id);
    if (!player || data.target === player.uid || !getPlayerByUid(room, data.target)?.connected) return;
    if (Date.now() < socket.data.nextGesture) return;
    socket.data.nextGesture = Date.now() + 1400;
    io.to(room.id).emit('gesture', { sender: player.uid, target: data.target, kind: data.kind });
  });

  socket.on('setTurnTimer', seconds => {
    const room = rooms[socket.data.roomId];
    if (!room || getPlayerBySocket(room, socket.id)?.uid !== room.hostUid)
      return fail('Only the host can set the timer.');
    if (!TURN_SECONDS.includes(seconds)) return fail('Invalid turn timer.');
    // An overdue pass takes priority even if its callback is still queued.
    if (room.clock && Date.now() >= room.clock.deadline) {
      passTurn(room, currentPlayer(room), true);
    }
    if (room.finished) return fail('The match is over.');
    if (room.turnSeconds === seconds) return;
    stopClock(room);
    room.turnSeconds = seconds;
    if (room.started) {
      const message = seconds ? `The host set the turn timer to ${seconds} seconds.` : 'The host turned off the turn timer.';
      log(room, message);
      notify(room, message);
    }
    emitState(room);
  });

  /* ---- START GAME (host only) -------------------------------------------*/
  socket.on('startGame', () => {
    const room = rooms[socket.data.roomId];
    if (!room) return fail('Room not found.');
    const me = getPlayerBySocket(room, socket.id);
    if (!me || me.uid !== room.hostUid) return fail('Only the host can start the game.');
    if (room.started) return fail('The game is already running.');
    if (room.players.length < 3) return fail('Need at least 3 players to start.');
    if (room.players.length > 6) return fail('Max 6 players.');
    if (room.players.some(p => p.character === null)) return fail('Everyone needs to choose a character.');
    startGame(room);
  });

  /* ---- PLAY CARDS --------------------------------------------------------*/
  socket.on('playCards', ({ indices, rank }) => {
    const room = rooms[socket.data.roomId];
    const player = actorOnTurn(room);
    if (!player) return;

    // ---- validate the selected card indices -----------------------------
    if (!Array.isArray(indices)) return fail('No cards selected.');
    const unique = [...new Set(indices.map(Number))];
    if (unique.length !== indices.length) return fail('Invalid card selection.');
    if (unique.length < 1 || unique.length > room.maxCardsPerPlay)
      return fail(`You must play between 1 and ${room.maxCardsPerPlay} cards.`);
    if (unique.some((i) => i < 0 || i >= player.hand.length || !Number.isInteger(i)))
      return fail('Invalid card selection.');

    // ---- decide which rank is being CLAIMED -----------------------------
    // When leading, the player declares any rank. Mid-round, the claim is
    // forced to the round's active rank (the bluff is in WHICH cards you lay).
    const leading = room.currentRank === null;
    let claimedRank;
    if (leading) {
      claimedRank = String(rank);
      if (!RANKS.includes(claimedRank)) return fail('Choose a rank to declare.');
      room.currentRank = claimedRank;
    } else {
      claimedRank = room.currentRank;
    }

    stopClock(room);
    if (confirmFinish(room)) return;
    // ---- remove the chosen cards from the hand (splice high->low) --------
    const playedCards = [];
    unique
      .sort((a, b) => b - a)
      .forEach((i) => {
        playedCards.push(player.hand.splice(i, 1)[0]);
      });

    // ---- move them onto the centre pile (face down, server-only) --------
    room.pile.push(...playedCards);
    io.to(room.id).emit('throwCards', { playerId: player.uid, count: playedCards.length, anger: player.anger });
    const emptiedHand = player.hand.length === 0;

    // Record this as the immediately-previous play (the only challengeable one).
    room.lastPlay = {
      playerUid: player.uid,
      playerName: player.name,
      count: playedCards.length,
      claimedRank,
      cards: playedCards,
      emptiedHand,
    };
    room.passesInARow = 0;

    log(
      room,
      leading
        ? `${player.name} started a new round — played ${playedCards.length} card(s) claiming ${rankLabel(claimedRank)}.`
        : `${player.name} played ${playedCards.length} card(s) claiming ${rankLabel(claimedRank)}.`
    );

    // Otherwise advance the turn to the next active player.
    room.turnIndex = nextActiveIndex(room, room.turnIndex);
    emitState(room);
  });

  /* ---- PASS --------------------------------------------------------------*/
  socket.on('pass', () => {
    const room = rooms[socket.data.roomId];
    const player = actorOnTurn(room);
    if (!player) return;
    // You cannot pass when leading — there is nothing on the table to pass on.
    if (room.currentRank === null) return fail('You are leading — you must play a card.');

    passTurn(room, player);
  });

  /* ---- CALL BLUFF --------------------------------------------------------*/
  socket.on('callBluff', () => {
    const room = rooms[socket.data.roomId];
    const challenger = actorOnTurn(room);
    if (!challenger) return;
    if (!room.lastPlay) return fail('There is nothing to doubt yet.');
    if (room.lastPlay.playerUid === challenger.uid) return fail('You cannot doubt your own play.');

    const accused = getPlayerByUid(room, room.lastPlay.playerUid);
    if (accused.finished) return fail('That final play has already been accepted.');
    stopClock(room);
    const claimedRank = room.lastPlay.claimedRank;
    const revealed = room.lastPlay.cards; // these get flipped face-up for all
    const pileSize = room.pile.length;

    // Snapshot the pile breakdown BEFORE it gets folded into a hand / cleared:
    //  - lastPlayCards: the challenged cards (public — everyone may see these)
    //  - restCards: the rest of this round's pile (PRIVATE — only the collector,
    //    since they're about to take these cards into their own hand anyway)
    const lastPlayCards = revealed.slice();
    const restCards = room.pile.slice(0, Math.max(0, room.pile.length - room.lastPlay.count));

    // THE TRUTH TEST: every card in the last play must match the declared rank.
    const wasBluff = revealed.some((c) => c.rank !== claimedRank);
    const accusedHadEmptied = room.lastPlay.emptiedHand;

    let penaltyPlayer, nextLeaderIdx;
    if (wasBluff) {
      // LIE: the accused picks up the whole pile; the challenger leads next.
      penaltyPlayer = accused;
      accused.hand.push(...room.pile);
      accused.finished = false; // picking up means they're back in the game
      nextLeaderIdx = room.players.findIndex((p) => p.uid === challenger.uid);
      log(
        room,
        `${challenger.name} called Bluff on ${accused.name} — caught lying! ${accused.name} picks up ${pileSize} card(s). ${challenger.name} starts a new round.`
      );
    } else {
      // TRUTH: the challenger picks up the whole pile; the truthful player leads.
      penaltyPlayer = challenger;
      challenger.hand.push(...room.pile);
      nextLeaderIdx = room.players.findIndex((p) => p.uid === accused.uid);
      log(
        room,
        `${challenger.name} called Bluff on ${accused.name} — but it was the truth! ${challenger.name} picks up ${pileSize} card(s).`
      );
    }

    const winner = wasBluff ? challenger : accused;
    penaltyPlayer.anger = Math.min(3, penaltyPlayer.anger + 1);
    winner.anger = Math.max(0, winner.anger - 1);

    // PUBLIC reveal — sent to EVERYONE. Shows only the challenged cards (never
    // the rest of the pile) plus who must collect, so clients can flip the
    // checked cards and animate the pile flying to the collector's seat.
    io.to(room.id).emit('bluffReveal', {
      challengerName: challenger.name,
      accusedName: accused.name,
      claimedRank,
      revealedCards: revealed,
      wasBluff,
      penaltyName: penaltyPlayer.name,
      anger: penaltyPlayer.anger,
      penaltyId: penaltyPlayer.uid, // so clients know which seat to fly cards to
      penaltyCount: pileSize,
    });

    // PRIVATE pickup — sent ONLY to the player who collects the pile. They get
    // the full breakdown (challenged cards on top, the rest below) to review at
    // their own pace; this view stays open until they close it manually.
    if (penaltyPlayer.connected && penaltyPlayer.socketId) {
      io.to(penaltyPlayer.socketId).emit('pilePickup', {
        wasBluff,
        claimedRank,
        lastPlayCards, // top row — the cards that were checked
        restCards, // bottom row — everything else they have to swallow
        totalCount: pileSize,
      });
    }

    room.pile = [];
    if (!wasBluff && accusedHadEmptied && confirmFinish(room)) return;
    startNewRound(room, nextLeaderIdx);
    emitState(room);
  });

  /* ---- BACK TO LOBBY (host only) ----------------------------------------*/
  socket.on('backToLobby', () => {
    const room = rooms[socket.data.roomId];
    if (!room) return fail('Room not found.');
    const me = getPlayerBySocket(room, socket.id);
    if (!me || me.uid !== room.hostUid) return fail('Only the host can return to the lobby.');
    room.started = false;
    room.finished = false;
    room.winnerName = null;
    room.standings = [];
    room.pile = [];
    room.currentRank = null;
    room.lastPlay = null;
    room.passesInARow = 0;
    room.turnIndex = 0;
    // Drop seats that are empty (disconnected) so the lobby is clean again.
    room.players = room.players.filter((p) => p.connected);
    room.players.forEach((p) => {
      p.anger = 0;
      p.hand = [];
      p.finished = false;
    });
    ensureHost(room);
    log(room, 'Returned to the lobby. The host can start a new game.');
    emitState(room);
  });

  /* ---- REMOVE A DISCONNECTED PLAYER (host only) -------------------------- */
  // When someone drops mid-game the table WAITS for them (their turns are
  // skipped and they can rejoin with the same name). The host can instead
  // remove them so play continues without them — their hand is discarded and
  // that seat can no longer be reclaimed. This is the host's "kick or wait"
  // choice the game pauses for.
  socket.on('removePlayer', ({ uid }) => {
    const room = rooms[socket.data.roomId];
    if (!room) return fail('Room not found.');
    if (room.finished) return fail('The match is over.');
    const me = getPlayerBySocket(room, socket.id);
    if (!me || me.uid !== room.hostUid) return fail('Only the host can remove players.');
    const target = getPlayerByUid(room, uid);
    if (!target) return fail('That player is no longer here.');
    if (target.connected) return fail('You can only remove players who have left.');

    // Remember who is on turn (by uid) and whether the leaver owns the pile.
    const currentTurnUid = room.players[room.turnIndex] ? room.players[room.turnIndex].uid : null;
    const ownsLastPlay = room.lastPlay && room.lastPlay.playerUid === uid;
    const name = target.name;

    // Drop the seat (their hand is discarded from play).
    room.players = room.players.filter((p) => p.uid !== uid);
    log(room, `${name} was removed by the host. Play continues without them.`);
    notify(room, `${name} was removed from the game.`);

    // If the game is over / not enough players remain, fall back to the lobby.
    if (!room.started) return emitState(room);
    if (finishIfReady(room)) return;
    if (room.players.length < 2) {
      room.started = false;
      room.finished = false;
      room.pile = [];
      room.currentRank = null;
      room.lastPlay = null;
      room.players.forEach((p) => { p.hand = []; p.finished = false; });
      ensureHost(room);
      log(room, 'Not enough players to continue — back to the lobby.');
      notify(room, 'Not enough players — returned to the lobby.');
      return emitState(room);
    }

    ensureHost(room);

    if (ownsLastPlay) {
      // Their cards were the active claim — nobody can challenge a player who
      // is gone, so discard the pile and start a clean round, led by whoever
      // was about to act.
      const li =
        currentTurnUid && currentTurnUid !== uid
          ? room.players.findIndex((p) => p.uid === currentTurnUid)
          : 0;
      startNewRound(room, li);
      log(room, `The round was reset. ${room.players[room.turnIndex].name} starts a new round.`);
    } else if (currentTurnUid === uid) {
      // The removed player was on turn -> move to the next active player.
      const nxt = nextActiveIndex(room, 0);
      room.turnIndex = nxt >= 0 ? nxt : 0;
    } else {
      // Keep the same player on turn; just fix the index after the array shift.
      const ti = room.players.findIndex((p) => p.uid === currentTurnUid);
      room.turnIndex = ti >= 0 ? ti : Math.max(0, nextActiveIndex(room, 0));
    }

    emitState(room);
  });

  /* ---- DISCONNECT --------------------------------------------------------*/
  socket.on('disconnect', () => {
    const room = rooms[socket.data.roomId];
    if (!room) return;
    const player = getPlayerBySocket(room, socket.id);
    if (!player) return;

    if (!room.started) {
      // In the LOBBY we simply remove the player from the seat list.
      room.players = room.players.filter((p) => p.uid !== player.uid);
      if (room.players.length === 0) {
        delete rooms[room.id]; // last person left -> tear the room down
        return;
      }
      ensureHost(room);
      log(room, `${player.name} left the lobby.`);
      notify(room, `${player.name} left the lobby.`);
      emitState(room);
      return;
    }

    // MID-GAME: keep the seat + hand but mark them gone; their turns are
    // skipped, and they can return by rejoining with the same name.
    player.connected = false;
    player.socketId = null;
    log(room, `${player.name} disconnected — they can rejoin with the same name.`);
    notify(room, `${player.name} left the table. They can rejoin with the same name.`);

    // A solo preview has no other human to take the turn or host controls.
    if (socket.data.practiceHost) {
      room.practicePaused = player.uid;
    } else {
      if (room.players[room.turnIndex]?.uid === player.uid) {
        const nxt = nextActiveIndex(room, room.turnIndex);
        if (nxt >= 0) room.turnIndex = nxt;
      }
      ensureHost(room);
    }

    // If everyone has dropped, retire the room; otherwise note any pause.
    if (room.players.every((p) => !p.connected)) {
      stopClock(room);
      delete rooms[room.id];
      return;
    }
    if (!room.finished && room.players.filter((p) => p.connected && !p.finished).length < 2) {
      log(room, 'Not enough connected players — the game is paused until someone returns.');
      notify(room, 'Game paused — waiting for players to return.');
    }
    emitState(room);
  });
});
