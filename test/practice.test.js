const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');
const { Server } = require('socket.io');

globalThis.WebSocket ??= require('ws');
const { io } = require('../node_modules/socket.io/client-dist/socket.io.js');

test('practice host can refresh during either turn without losing the table', { timeout: 15000 }, async t => {
  // Exercise the actual preview server and its bots on a separate loopback port.
  process.env.PORT = '0';
  process.env.BLUFF_PREVIEW = '1';
  const attach = t.mock.method(Server.prototype, 'attach');
  require('../server');
  attach.mock.restore();
  const game = attach.mock.calls[0].this;
  t.after(() => game.close());
  await once(game.httpServer, 'listening');
  const url = 'http://127.0.0.1:' + game.httpServer.address().port;
  const connect = practice => io(url, {
    query: { practice }, transports: ['websocket'], forceNew: true, reconnection: false,
  });
  const next = (socket, ready = () => true) => new Promise(resolve => {
    function receive(state) {
      if (!ready(state)) return;
      socket.off('gameState', receive);
      resolve(state);
    }
    socket.on('gameState', receive);
  });
  const username = 'Ada';
  let host = connect(1);
  const seated = next(host, state => state.players.length === 4 && state.players.every(p => p.character !== null));
  host.emit('createRoom', { username, character: 1, deckSize: 104 });
  const { roomId } = await seated;
  host.emit('startGame');
  const start = await next(host);
  assert.equal(start.currentTurnId, start.you.id);

  async function refresh(before, delay, practice) {
    host.disconnect();
    await wait(delay);
    host = connect(practice);
    host.emit('joinRoom', { roomId, username });
    const after = await next(host);
    assert.deepEqual(after.you, before.you);
    assert.deepEqual(after.players, before.players);
    assert.equal(after.currentTurnId, before.currentTurnId);
    assert.equal(after.hostId, start.you.id);
    assert.equal(after.pileCount, before.pileCount);
  }
  // Rejoining by invite alone must reclaim the original practice seat too.
  await refresh(start, 150, 0);
  host.emit('playCards', { indices: [0], rank: start.you.hand[0].rank });
  const played = await next(host);
  assert.notEqual(played.currentTurnId, start.you.id);
  await refresh(played, 3000, 1); // Longer than the bot's normal 2.7s turn.
  const resumed = await next(host);
  assert.notEqual(resumed.currentTurnId, played.currentTurnId);
});
