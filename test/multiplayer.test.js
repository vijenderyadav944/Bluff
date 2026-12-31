const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');

// The browser bundle ships with the server. Older Node versions need a WebSocket.
globalThis.WebSocket ??= require('ws');
const { io } = require('../node_modules/socket.io/client-dist/socket.io.js');
const next = (socket, event) => new Promise(resolve => socket.once(event, resolve));

test('multiplayer table', { timeout: 15000 }, async t => {
  // The app listens on import. Bind only loopback and let the OS choose a free port.
  const listen = http.Server.prototype.listen;
  const hook = t.mock.method(http.Server.prototype, 'listen', function () {
    return listen.call(this, 0, '127.0.0.1');
  });
  require('../server');
  hook.mock.restore();
  const server = hook.mock.calls[0].result;
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;

  for (const [deckSize, limit] of [[52, 4], [104, 8]]) {
    await t.test(deckSize + ' cards', async t => {
      const seats = [];
      t.after(() => seats.forEach(s => s.disconnect()));
      const join = () => {
        const socket = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
        seats.push(socket);
        return socket;
      };
      // Wait for every observer, so a previous turn can't satisfy a later assertion.
      const send = (actor, event, payload) => {
        const states = Promise.all(seats.map(s => next(s, 'gameState')));
        actor.emit(event, payload);
        return states;
      };
      const reject = async (actor, event, payload, message) => {
        const error = next(actor, 'errorMsg');
        actor.emit(event, payload);
        assert.match((await error).message, message);
      };

      const host = join();
      const [{ roomId }] = await send(host, 'createRoom', { username: 'Ada', deckSize, character: 12 });
      const second = join();
      await send(second, 'joinRoom', { username: 'Ben', character: 12, roomId });
      const third = join();
      const [lobby] = await send(third, 'joinRoom', { username: 'Cam', character: 0, roomId });
      assert.deepEqual(lobby.players.map(p => p.character), [12, null, 0]);
      await reject(host, 'startGame', undefined, /choose a character/i);
      await reject(second, 'chooseCharacter', 12, /taken/i);
      await reject(host, 'chooseCharacter', 6, /release/i);
      await send(host, 'chooseCharacter', null);
      await send(second, 'chooseCharacter', 12);
      await send(host, 'chooseCharacter', 6);
      let states = await send(host, 'startGame');
      for (const state of states) {
        assert.deepEqual(state.players.map(p => p.character), [6, 12, 0]);
        assert.equal(state.maxCardsPerPlay, limit);
      }

      const [a, b, c] = states.map(s => s.you.id);
      const gestures = seats.map(s => next(s, 'gesture'));
      second.emit('gesture', { target: b, kind: 'peace' });
      second.emit('gesture', { target: c, kind: 'invalid' });
      second.emit('gesture', { target: c, kind: 'point', sender: a });
      for (const gesture of await Promise.all(gestures)) {
        assert.deepEqual(gesture, { sender: b, target: c, kind: 'point' });
      }

      const indices = Array.from({ length: limit }, (_, i) => i);
      await reject(host, 'playCards', { indices: [...indices, limit], rank: 'A' }, /between/i);
      // Honest play keeps the leader, so the same challenger can lose repeatedly.
      for (const anger of [1, 2, 3, 3]) {
        const rank = states[0].you.hand[0].rank;
        await send(host, 'playCards', { indices: [0], rank });
        states = await send(second, 'callBluff');
        assert.deepEqual(states[0].players.map(p => p.anger), [0, anger, 0]);
      }
      // Force a lie regardless of the shuffle. The winner cools off one level.
      const rank = states[0].you.hand[0].rank === 'A' ? 'K' : 'A';
      states = await send(host, 'playCards', { indices, rank });
      assert.equal(states[1].pileCount, limit);
      const reveal = next(third, 'bluffReveal');
      states = await send(second, 'callBluff');
      assert.equal((await reveal).revealedCards.length, limit);
      for (const state of states) {
        assert.deepEqual(state.players.map(p => p.anger), [1, 2, 0]);
        assert.equal(state.pileCount, 0);
        assert.equal(state.currentTurnId, b);
      }
      assert.equal(states.reduce((sum, state) => sum + state.you.hand.length, 0), deckSize);
      const flight = next(third, 'throwCards');
      await send(second, 'playCards', { indices, rank: 'K' });
      assert.deepEqual(await flight, { playerId: b, count: limit, anger: 2 });
      states = await send(third, 'playCards', { indices, rank: 'K' });
      assert.equal(states[0].pileCount, 2 * limit);
      assert.ok(!('cards' in states[0].lastPlay));
      assert.ok(states[0].players.every(p => !('hand' in p)));

      // A rejoin preserves the original character even if the new tab requests another.
      const offline = Promise.all([host, third].map(s => next(s, 'gameState')));
      seats.splice(1, 1)[0].disconnect();
      await offline;
      const [, , resumed] = await send(join(), 'joinRoom', { username: 'Ben', roomId, character: 0 });
      assert.equal(resumed.you.id, b);
      assert.deepEqual(resumed.you.hand, states[1].you.hand);
      assert.equal(resumed.players[1].character, 12);
      assert.equal(resumed.players[1].anger, 2);

      // The host was about to act. Losing that connection must advance the
      // turn, transfer the host role and leave a removable seat.
      const afterDrop = Promise.all(seats.slice(1).map(s => next(s, 'gameState')));
      seats.shift().disconnect();
      const [away] = await afterDrop;
      assert.equal(away.hostId, b);
      assert.equal(away.currentTurnId, b);
      assert.equal(away.players.find(p => p.id === a).connected, false);
      await reject(third, 'removePlayer', { uid: a }, /only the host/i);
      const [continued] = await send(seats[1], 'removePlayer', { uid: a });
      assert.equal(continued.players.length, 2);
      assert.equal(continued.currentTurnId, b);
      assert.equal(continued.pileCount, 2 * limit);
      assert.equal(continued.phase, 'game');
    });
  }

  async function table(t, count) {
    const seats = [];
    t.after(() => seats.forEach(s => s.disconnect()));
    function connect() {
      return io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    }
    async function send(index, event, payload) {
      const states = Promise.all(seats.map(s => next(s, 'gameState')));
      seats[index].emit(event, payload);
      return states;
    }
    async function reject(index, event, payload, pattern) {
      const error = next(seats[index], 'errorMsg');
      seats[index].emit(event, payload);
      assert.match((await error).message, pattern);
    }
    seats.push(connect());
    const [{ roomId }] = await send(0, 'createRoom', { username: 'P0' });
    for (let i = 1; i < count; i++) {
      seats.push(connect());
      await send(i, 'joinRoom', { username: 'P' + i, roomId });
    }
    const play = (i, n, rank = 'A') => send(i, 'playCards', { indices: Array.from({ length: n }, (_, j) => j), rank });
    return { seats, send, reject, play, roomId, connect };
  }

  await t.test('timer is host-only, skips an idle lead, clears passed piles and stops in the lobby', async t => {
    const { seats, send, reject, play } = await table(t, 3);
    await reject(1, 'setTurnTimer', 10, /host/);
    await reject(0, 'setTurnTimer', -5, /Invalid/);
    const [lobby] = await send(0, 'setTurnTimer', 10);
    assert.equal(lobby.turnSeconds, 10);
    assert.equal(lobby.turnDeadline, null);
    // Capture only the game's 10-second callbacks, leaving the live sockets alone.
    const timers = [];
    const schedule = global.setTimeout;
    t.mock.method(global, 'setTimeout', (fn, delay, ...args) => {
      if (delay === 10000) timers.push(fn);
      return schedule(fn, delay, ...args);
    });
    async function expire() {
      const states = Promise.all(seats.map(s => next(s, 'gameState')));
      timers.at(-1)();
      return states;
    }
    const [a,b,c] = await send(0, 'startGame');
    assert.ok(a.turnDeadline > a.serverTime);
    assert.equal(a.turnDeadline, c.turnDeadline);
    await reject(1, 'setTurnTimer', 20, /host/);
    await reject(0, 'pass', undefined, /leading/);
    const stale = timers.at(-1);
    const [skipped] = await expire();
    assert.equal(skipped.currentTurnId, b.you.id);
    assert.equal(skipped.leading, true);
    assert.deepEqual(skipped.you.hand, a.you.hand);
    stale();
    await play(1, 1);
    const [passed] = await expire();
    assert.equal(passed.currentTurnId, a.you.id);
    assert.equal(passed.pileCount, 1);
    const [cleared] = await expire();
    assert.equal(cleared.pileCount, 0);
    assert.equal(cleared.currentTurnId, b.you.id);
    const [reset] = await send(0, 'backToLobby');
    assert.equal(reset.turnDeadline, null);
    assert.equal(reset.turnSeconds, 10);
    await send(0, 'startGame');
    for (let round = 0; round < 4; round++)
      for (let i = 0; i < 3; i++) await play(i, 4);
    await play(0, 2);
    const [finish] = await expire();
    assert.equal(finish.finished, true);
    assert.equal(finish.turnDeadline, null);
    assert.equal(finish.standings[0].id, a.you.id);
    await reject(0, 'setTurnTimer', 20, /over/);
  });

  await t.test('host can enable, change and cancel the timer during another player’s turn', async t => {
    const { seats, send, reject, play } = await table(t, 3);
    await send(0, 'startGame');
    const [, before] = await play(0, 2);
    assert.equal(before.turnDeadline, null);
    const timers = [];
    const schedule = global.setTimeout;
    t.mock.method(global, 'setTimeout', (fn, delay, ...args) => {
      if (delay === 10000 || delay === 45000) timers.push(fn);
      return schedule(fn, delay, ...args);
    });
    const [, enabled] = await send(0, 'setTurnTimer', 10);
    assert.ok(enabled.turnDeadline > enabled.serverTime);
    await reject(1, 'setTurnTimer', 0, /host/);
    await reject(0, 'setTurnTimer', 999, /Invalid/);
    const updated = await send(0, 'setTurnTimer', 45);
    for (const state of updated) {
      assert.equal(state.turnSeconds, 45);
      assert.equal(state.turnDeadline, updated[0].turnDeadline);
      assert.ok(state.turnDeadline > enabled.turnDeadline + 34000);
      assert.equal(state.currentTurnId, before.you.id);
      assert.deepEqual(state.lastPlay, before.lastPlay);
      assert.equal(state.pileCount, 2);
    }
    assert.deepEqual(updated[1].you.hand, before.you.hand);
    timers[0](); // A queued callback from the old timer cannot pass this turn.
    const [, off] = await send(0, 'setTurnTimer', 0);
    assert.equal(off.turnDeadline, null);
    assert.equal(off.turnSeconds, 0);
    timers[1]();
    const [nextTurn] = await send(1, 'pass');
    assert.equal(nextTurn.currentTurnId, nextTurn.players[2].id);
    assert.equal(nextTurn.turnDeadline, null);
    const [reset] = await send(0, 'setTurnTimer', 10);
    seats[0].emit('setTurnTimer', 10);
    await reject(0, 'setTurnTimer', -1, /Invalid/);
    assert.ok(reset.turnDeadline);
    assert.equal(timers.length, 3);
  });

  await t.test('a seat change preserves the deadline, a pause stops it, and returning restarts it', async t => {
    const { send, seats, connect, roomId } = await table(t, 3);
    await send(0, 'setTurnTimer', 30);
    const [start] = await send(0, 'startGame');
    async function drop() {
      const leaving = seats.pop();
      const update = Promise.all(seats.map(s => next(s, 'gameState')));
      leaving.disconnect();
      return (await update)[0];
    }
    assert.equal((await drop()).turnDeadline, start.turnDeadline);
    const paused = await drop();
    assert.equal(paused.turnDeadline, null);
    assert.equal(paused.currentTurnId, null);
    const [changed] = await send(0, 'setTurnTimer', 15);
    assert.equal(changed.turnDeadline, null);
    assert.equal(changed.turnSeconds, 15);
    seats.push(connect());
    const [resumed] = await send(1, 'joinRoom', { username: 'P1', roomId });
    assert.equal(resumed.currentTurnId, start.you.id);
    assert.ok(resumed.turnDeadline > resumed.serverTime);
    assert.equal(resumed.turnSeconds, 15);
    const [continued] = await send(0, 'removePlayer', { uid: start.players[2].id });
    assert.equal(continued.turnDeadline, resumed.turnDeadline);
    assert.equal(continued.finished, false);
  });

  await t.test('five players earn three places, then reset for the next deal', async t => {
    const { seats, send, reject, play, roomId, connect } = await table(t, 5);
    const [start] = await send(0, 'startGame');
    assert.equal(start.turnDeadline, null);
    for (let round = 0; round < 2; round++)
      for (let i = 0; i < 5; i++) await play(i, 4);
    const [pending] = await play(0, 3);
    assert.deepEqual(pending.standings, []);
    await reject(1, 'playCards', { indices: [], rank: 'A' }, /between/);
    const [first] = await play(1, 3);
    assert.deepEqual(first.standings.map(p => p.name), ['P0']);
    assert.equal(first.finished, false);
    assert.equal(first.players[0].finished, true);
    await reject(0, 'pass', undefined, /turn/);
    const [second] = await send(2, 'pass');
    assert.deepEqual(second.standings.map(p => p.name), ['P0', 'P1']);
    assert.equal(second.lastPlay.challengeable, false);
    await reject(3, 'callBluff', undefined, /accepted/);
    await send(3, 'pass');
    const [fresh] = await send(4, 'pass');
    assert.equal(fresh.currentTurnId, fresh.players[2].id);
    assert.equal(fresh.leading, true);
    await play(2, 2);
    const over = next(seats[0], 'gameOver');
    const [final] = await send(3, 'pass');
    assert.equal(final.finished, true);
    assert.equal(final.currentTurnId, null);
    assert.equal(final.winnerName, 'P0');
    assert.deepEqual(final.standings.map(p => p.name), ['P0','P1','P2']);
    assert.deepEqual((await over).standings, final.standings);
    assert.ok(final.standings.every(p => !('hand' in p)));
    const away = Promise.all(seats.slice(0,4).map(s => next(s, 'gameState')));
    seats.pop().disconnect();
    await away;
    seats.push(connect());
    const resumed = await send(4, 'joinRoom', { username: 'P4', roomId });
    assert.deepEqual(resumed[4].standings, final.standings);
    const [lobby] = await send(0, 'backToLobby');
    assert.deepEqual(lobby.standings, []);
    assert.ok(lobby.players.every(p => !p.finished));
  });

  await t.test('a challenged final card earns a place only when honest', async t => {
    const { send, play } = await table(t, 4);
    await send(0, 'startGame');
    let states;
    // Leave one card each and clear the pile so the leader chooses a rank.
    for (let round = 0; round < 3; round++)
      for (let i = 0; i < 4; i++) await play(i, 4);
    for (let i = 0; i < 3; i++) states = await send(i, 'pass');
    const rank = states[3].you.hand[0].rank;
    await play(3, 1, rank === 'K' ? 'Q' : 'K');
    const [caught] = await send(0, 'callBluff');
    assert.equal(caught.players[3].cardCount, 1);
    assert.deepEqual(caught.standings, []);
    await play(0, 1, caught.you.hand[0].rank);
    const [honest] = await send(1, 'callBluff');
    assert.equal(honest.standings[0].name, 'P0');
    assert.equal(honest.players[1].cardCount, 2);
    assert.equal(honest.currentTurnId, honest.players[1].id);
    assert.equal(honest.finished, false);
  });
});
