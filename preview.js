// Local-only practice opponents use the same public events as human players.
const fs = require('node:fs');
const { io: connect } = require('./node_modules/socket.io/client-dist/socket.io.js');

module.exports = (io, port) => {
  let update;
  fs.watch(__dirname + '/public', (_, file) => {
    if (!file || !/\.(css|html|js)$/.test(file)) return;
    clearTimeout(update);
    update = setTimeout(() => io.emit('previewUpdate', file), 450);
  });
  io.on('connection', host => {
    if (host.handshake.query.practice !== '1') return;
    host.once('createRoom', () => setImmediate(() => {
      const roomId = host.data.roomId;
      if (!roomId) return;
      const bots = [1, 2, 8].map((character, i) => {
        const bot = connect('http://127.0.0.1:' + port, { transports: ['websocket'], reconnection: false });
        bot.emit('joinRoom', { roomId, username: ['Ruby', 'Bruno', 'Pearl'][i] + ' (bot)', character });
        let timer, state, plays = 0;
        bot.on('gameState', next => {
          state = next;
          if (next.phase === 'lobby') {
            clearTimeout(timer);
            const me = next.players.find(p => p.id === next.you.id);
            if (!me || me.character !== null) return;
            const free = [character, ...Array.from({length: 13}, (_, n) => n)].find(n => !next.players.some(p => p.character === n));
            bot.emit('chooseCharacter', free);
            return;
          }
          clearTimeout(timer);
          if (!state.you.isTurn || state.finished) return;
          timer = setTimeout(() => {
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
          if (state && e.target === state.you.id) setTimeout(() => bot.emit('gesture', { target: e.sender, kind: 'peace' }), 1800);
        });
        bot.on('disconnect', () => clearTimeout(timer));
        return bot;
      });
      host.once('disconnect', () => bots.forEach(bot => bot.disconnect()));
    }));
  });
};
