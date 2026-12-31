// Presentation only. Keep the original player identity for reconnects and explicit invites.
(() => {
  const byId = id => document.getElementById(id);
  const root = document.documentElement;
  const key = 'bluff_streamer';
  const seats = new Map();
  let enabled = false, privateTable = false, raw, hold;
  try { enabled = localStorage.getItem(key) === 'on'; privateTable = localStorage.getItem('bluff_privacy') === 'on'; } catch {}
  const invite = new URLSearchParams(location.search).get('room') || history.state?.bluffRoom;

  function address(roomId) {
    const url = new URL(location.href);
    if (enabled) {
      const practice = url.searchParams.get('practice') === '1';
      url.search = practice ? '?practice=1' : '';
      url.hash = '';
    } else if (roomId) {
      url.searchParams.set('room', roomId);
    }
    // Reload can still prefill the invite without putting it in browser capture.
    history.replaceState({ ...history.state, bluffRoom: roomId }, '', url);
  }

  function alias(id) {
    if (!id) return 'Player';
    if (!seats.has(id)) seats.set(id, 'Seat ' + (seats.size + 1));
    return seats.get(id);
  }
  function safeName(name) {
    return privateTable ? alias(raw?.players.find(p => p.name === name)?.id) : name;
  }
  function present(payload) {
    stopPeek();
    if (payload.roomId !== raw?.roomId) seats.clear();
    raw = payload;
    if (!privateTable) return raw;
    return {
      ...raw,
      players: raw.players.map(p => ({ ...p, name: alias(p.id) })),
      standings: raw.standings.map(p => ({ ...p, name: alias(p.id) })),
      lastPlay: raw.lastPlay && { ...raw.lastPlay, playerName: alias(raw.lastPlay.playerId) },
      winnerName: raw.standings.length ? alias(raw.standings[0].id) : null,
      // These are free-form server strings and can include names of departed players.
      log: ['Table history is hidden while names are hidden.'],
    };
  }
  function reveal(event) {
    return privateTable ? {
      ...event,
      challengerName: safeName(event.challengerName),
      accusedName: safeName(event.accusedName),
      penaltyName: alias(event.penaltyId),
    } : event;
  }
  const isMasked = () => privateTable && root.dataset.peek !== 'hand';
  window.streamMode = {
    get enabled() { return enabled; },
    get privateTable() { return privateTable; },
    invite, address, alias, safeName, present, reveal, isMasked,
    selfName: () => raw.players.find(p => p.id === raw.you.id)?.name,
  };

  const toggles = [];
  function button(className) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'btn btn--small btn--ghost ' + className;
    return node;
  }
  function toggle() {
    const node = button('stream-toggle');
    node.title = 'Hide the room code on screen and in the address bar';
    node.setAttribute('aria-label', 'Streamer mode');
    node.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6Z"/><path class="stream-check" d="m8 12 3 3 5-6"/></svg><span>Streamer mode</span>';
    node.addEventListener('click', () => {
      enabled = !enabled;
      try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch {}
      address(raw?.roomId || invite);
      sync();
    });
    toggles.push(node);
    return node;
  }

  const privacy = document.createElement('label');
  privacy.className = 'table-privacy';
  privacy.innerHTML = '<input type="checkbox"> Hide player names and cards';
  const extra = privacy.firstChild;
  extra.checked = privateTable;
  extra.addEventListener('change', () => {
      stopPeek();
      privateTable = extra.checked;
      try { localStorage.setItem('bluff_privacy', privateTable ? 'on' : 'off'); } catch {}
      sync();
      byId('toast').hidden = true;
      byId('gesture-stage').replaceChildren();
      byId('gesture-menu').hidePopover?.();
      byId('reveal-overlay').hidden = true;
      document.querySelectorAll('.penalty-meter').forEach(el => el.remove());
      if (raw) {
        state = present(raw);
        if (state.phase === 'lobby') renderLobby();
        else renderGame();
      }
      changed();
  });
  byId('log-body').before(privacy);
  function sync() {
    root.classList.toggle('streamer-on', enabled);
    root.classList.toggle('table-private', privateTable);
    if (raw) {
      byId('lobby-code').textContent = byId('game-room').textContent = enabled ? 'Hidden' : raw.roomId;
    }
    byId('join-code').placeholder = enabled ? '••••' : 'ABCD';
    for (const node of toggles) node.setAttribute('aria-pressed', String(enabled));
  }
  document.querySelector('.home-panels').append(toggle());
  byId('change-character').after(toggle());
  byId('btn-log-toggle').before(toggle());
  sync();
  if (enabled) address(invite);

  // Keep the card order and selection intact. Only an intentional sustained
  // press can show the faces, and only in the currently active area.
  function changed() {
    labelCards();
    window.dispatchEvent(new Event('streamchange'));
  }
  function labelCards() {
    const hand = raw?.you.hand;
    if (!hand) return;
    for (const [i, node] of [...byId('hand').children].entries()) {
      const card = hand[node.dataset.index];
      if (card) node.setAttribute('aria-label', isMasked() ? 'Face-down card ' + (i + 1) : card.rank + ' ' + card.suit);
    }
  }
  new MutationObserver(labelCards).observe(byId('hand'), { childList: true });
  function stopPeek() {
    if (!hold) return;
    clearTimeout(hold.timer);
    hold = null;
    delete root.dataset.peek;
    changed();
  }
  function startPeek(input) {
    if (!privateTable || hold || byId('screen-game').hidden || !byId('over-overlay').hidden) return;
    const area = byId('pickup-overlay').hidden ? 'hand' : 'pickup';
    hold = { input, timer: setTimeout(() => {
      root.dataset.peek = area;
      changed();
    }, 240) };
  }
  function peek() {
    const node = button('stream-peek');
    node.textContent = 'Hold to show cards (P)';
    node.title = 'Your viewers will see the cards while you hold this button or P';
    node.setAttribute('aria-keyshortcuts', 'P');
    node.addEventListener('pointerdown', e => {
      if (e.button || !e.isPrimary) return;
      node.setPointerCapture(e.pointerId);
      startPeek(e.pointerId);
    });
    node.addEventListener('contextmenu', e => e.preventDefault());
    return node;
  }
  document.querySelector('.hand-tools').append(peek());
  byId('pickup-head').after(peek());
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, e => { if (hold?.input === e.pointerId) stopPeek(); }, true);
  }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') stopPeek();
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.matches?.('input,select,textarea,[contenteditable]')) return;
    if (e.code === 'KeyP' || (e.target.matches?.('.stream-peek') && ['Space', 'Enter'].includes(e.code))) {
      startPeek(e.code);
    }
  });
  window.addEventListener('keyup', e => { if (hold?.input === e.code) stopPeek(); }, true);
  window.addEventListener('blur', stopPeek);
  window.addEventListener('pagehide', stopPeek);
  document.addEventListener('visibilitychange', stopPeek);
  new MutationObserver(stopPeek).observe(byId('pickup-overlay'), { attributes: true, attributeFilter: ['hidden'] });
})();
