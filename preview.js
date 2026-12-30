// Local-only practice opponents use the same public events as human players.
const fs = require('node:fs');
globalThis.WebSocket ??= require('ws');
const { io: connect } = require('./node_modules/socket.io/client-dist/socket.io.js');
const REJOIN_WINDOW = 90_000;

module.exports = io => {
  let update;
  const watcher = fs.watch(__dirname + '/public', (_, file) => {
    if (!file || !/\.(css|html|js)$/.test(file)) return;
    clearTimeout(update);
    update = setTimeout(() => io.emit('previewUpdate', file), 450);
  });
  io.httpServer.once('close', () => watcher.close());
  // Key sessions by the server-assigned seat, never by the name or invite alone.
  const sessions = new Map();
  io.on('connection', host => {
    let session;
    host.onAnyOutgoing((event, data) => {
      if (event !== 'gameState') return;
      const owner = data.you.id;
      if (!session) {
        session = sessions.get(owner);
        if (!session) {
          if (host.handshake.query.practice !== '1' || !data.you.isHost ||
              data.phase !== 'lobby' || data.players.length !== 1) return;
          session = { owner, bots: [] };
          sessions.set(owner, session);
          session.bots = createBots(data.roomId, session);
        }
        clearTimeout(session.expiry);
        session.paused = false;
        host.data.practiceHost = true;
      }
      session.phase = data.phase;
    });
    host.once('disconnect', () => {
      if (!session) return;
      session.paused = true;
      const close = () => {
        sessions.delete(session.owner);
        session.bots.forEach(bot => bot.disconnect());
      };
      // Lobby seats are removed immediately. Only game seats can be reclaimed.
      if (session.phase === 'lobby') close();
      else session.expiry = setTimeout(close, REJOIN_WINDOW).unref();
    });
  });

  function createBots(roomId, session) {
    const port = io.httpServer.address().port;
    return [1, 2, 8].map((character, i) => {
      const bot = connect('http://127.0.0.1:' + port, { transports: ['websocket'], reconnection: false });
      bot.emit('joinRoom', { roomId, username: ['Ruby', 'Bruno', 'Pearl'][i] + ' (bot)', character });
      let timer, gestureTimer, state, plays = 0;
      bot.on('gameState', next => {
        state = next;
        clearTimeout(timer);
        if (session.paused) return;
        if (next.phase === 'lobby') {
          const me = next.players.find(p => p.id === next.you.id);
          if (!me || me.character !== null) return;
          const free = [character, ...Array.from({length: 13}, (_, n) => n)].find(n => !next.players.some(p => p.character === n));
          bot.emit('chooseCharacter', free);
          return;
        }
        if (!state.you.isTurn || state.finished) return;
        timer = setTimeout(() => {
          if (session.paused) return;
          const hand = state.you.hand;
          const rank = state.currentRank || hand[0].rank;
          const match = hand.findIndex(c => c.rank === rank);
          plays++;
          if (!state.leading && (state.lastPlay.count >= 3 || (plays + i) % 4 === 0)) bot.emit('callBluff');
          else if (!state.leading && match < 0 && plays % 2 === 0) bot.emit('pass');
          else bot.emit('playCards', { indices: [Math.max(0, match)], rank });
        }, 2700);
      });
      bot.on('gesture', e => {
        if (session.paused || e.target !== state?.you.id) return;
        clearTimeout(gestureTimer);
        gestureTimer = setTimeout(() => {
          if (!session.paused) bot.emit('gesture', { target: e.sender, kind: 'peace' });
        }, 1800);
      });
      bot.on('disconnect', () => {
        clearTimeout(timer);
        clearTimeout(gestureTimer);
      });
      return bot;
    });
  }
};
