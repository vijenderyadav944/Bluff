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
});
