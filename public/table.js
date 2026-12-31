// The seat order stays clockwise from the viewer, even on rejoin.
const cast = ['Raccoon', 'Fox', 'Bear', 'Raven', 'Leopard', 'Ram', 'Owl', 'Panther', 'Rabbit', 'Lioness', 'Zebra', 'Doe', 'Meera'];
const meeraId = cast.indexOf('Meera');
const pickerIds = cast.map((_, id) => id).filter(id => id !== meeraId);
const gestures = [
  ['point', 'Point'], ['up', 'Thumbs up'], ['down', 'Thumbs down'], ['peace', 'Peace'], ['finger', 'Middle finger'],
];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let character = 0;
let targetId;
let lastThrow;

let lastGesture = 0;
const faces = new Map();

function rememberCharacter(id) {
  character = id;
  try { localStorage.setItem('bluff_character', String(id)); } catch {}
}

function characterByName(value) {
  const name = value?.trim().toLowerCase();
  return cast.findIndex(n => n.toLowerCase() === name);
}

function setupTable() {
  try { character = Number(localStorage.getItem('bluff_character')) || 0; } catch {}
  if (!cast[character]) character = 0;
  if (practice) $('player-note').textContent = 'Practice with three bots';
  pickCharacters();
  // Editing the displayed name in Elements doesn't fire an input event.
  const label = $('character-name');
  new MutationObserver(() => {
    if (state || label.textContent === cast[character]) return;
    const id = characterByName(label.textContent);
    if (id >= 0) rememberCharacter(id);
    pickCharacters();
  }).observe(label, { childList: true, characterData: true, subtree: true });

  // Keep the portrait attribute shortcut working too, without requiring a click.
  for (const area of [$('characters'), $('lobby-characters')]) {
    new MutationObserver(changes => {
      if (area.hidden || area.closest('main').hidden) return;
      for (const { target } of changes) {
        if (target.matches('button') && characterByName(target.dataset.character) === meeraId) {
          target.click();
        }
      }
    }).observe(area, { attributes: true, attributeFilter: ['data-character'], subtree: true });
  }
  function changeMode(join) {
    $('open-mode').setAttribute('aria-pressed', !join);
    $('join-mode').setAttribute('aria-pressed', join);
    $('join-panel').hidden = !join;
    $('open-panel').hidden = join;
    const from = join ? $('create-name') : $('join-name');
    const to = join ? $('join-name') : $('create-name');
    if (from.value) to.value = from.value;
  }
  $('open-mode').onclick = () => changeMode(false);
  $('join-mode').onclick = () => changeMode(true);
  if (urlRoom) changeMode(true);
  $('create-name').onkeydown = e => { if (e.key === 'Enter') $('btn-create').click(); };
  $('join-name').onkeydown = e => { if (e.key === 'Enter') joinFromInputs(); };
  $('btn-log-toggle').onclick = () => {
    $('logpanel').inert = false;
    $('btn-log-close').focus();
  };
  $('btn-log-close').onclick = () => {
    $('logpanel').inert = true;
    $('btn-log-toggle').focus();
  };
  // iPhones have no full screen for web pages, so the button stays hidden there.
  const full = $('btn-full');
  full.hidden = !document.fullscreenEnabled;
  full.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  document.addEventListener('fullscreenchange', () => {
    const label = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
    full.querySelector('span').textContent = label;
    full.title = `${label} (F)`;
  });
  document.addEventListener('keydown', e => {
    if (e.code !== 'KeyF' || full.hidden || $('screen-game').hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,select,textarea')) return;
    full.click();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('pickup-overlay').hidden) $('pickup-close').click();
    else if (!$('logpanel').inert) $('btn-log-close').click();
  });
  gestures.forEach(([kind, label], i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = '<img alt="" src="art/gesture' + i + '.webp"><span>' + label + '</span>';
    button.onclick = () => {
      $('gesture-menu').hidePopover();
      if (Date.now() - lastGesture < 1400) return toast('Give it a moment.');
      lastGesture = Date.now();
      socket.emit('gesture', { target: targetId, kind });
    };
    $('gestures').append(button);
  });
  document.addEventListener('handicons', e => $('gestures').querySelectorAll('img').forEach((img, i) => { img.src = e.detail[i]; }));
  socket.on('gesture', animateGesture);
  socket.on('throwCards', throwCards);
  $('screen-game').addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons || reduced.matches || $('gesture-menu').matches(':popover-open')) return;
    look((e.clientX / innerWidth - .5) * 2);
  });
  $('screen-game').addEventListener('pointerleave', () => look(0));
  document.addEventListener('keydown', e => {
    if (!state || state.phase !== 'game' || e.target.matches('input,select') || reduced.matches) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') look(e.key === 'ArrowLeft' ? -1 : 1);
  });
  document.addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) look(0); });
  let expression = 0;
  setInterval(() => {
    if (reduced.matches || document.hidden || state?.finished) return;
    const face = ['glance', 'pout', 'scrunch'][expression++ % 3];
    if (!state && character === meeraId) {
      const cover = $('cover-character');
      cover.src = 'art/' + face + '.webp';
      animate(cover, [{ rotate: '0deg' }, { rotate: '-2deg' }, { rotate: '0deg' }], 1450);
      setTimeout(() => {
        if (character === meeraId) cover.src = 'art/player' + meeraId + '.webp';
      }, 1650);
    } else if (!window.world3D && state?.phase === 'game') {
      const meera = state.players.find(p => p.character === meeraId);
      if (meera && meera.anger < 2 && $('pickup-overlay').hidden && $('reveal-overlay').hidden) expressionFor(meera.id, face);
    }
  }, 6900);
}

function look(amount) {
  if (window.world3D) return window.world3D.look(amount);
  $('scene').style.setProperty('--look', amount);
}

function pickCharacters(lobby = false) {
  const area = $(lobby ? 'lobby-characters' : 'characters');
  const current = lobby ? state.players.find(p => p.id === myUid).character : character;
  // Persist a lobby switch only once the server accepts the reservation.
  if (lobby && current !== null && current !== character) rememberCharacter(current);
  if (!lobby) {
    if ($('character-name').textContent !== cast[current]) $('character-name').textContent = cast[current];
    const preview = $('cover-character');
    preview.parentElement.hidden = current === 0;
    if (current !== 0) {
      preview.src = 'art/player' + current + '.webp';
      animate(preview, [{ opacity: .3, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], 230);
    }
  }
  pickerIds.forEach((i, slot) => {
    const name = cast[i];
    let button = area.children[slot];
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.dataset.character = name;
      button.innerHTML = '<img alt="">';
      button.onclick = () => {
        const choice = characterByName(button.dataset.character);
        if (choice < 0) return toast('Unknown character.');
        if (lobby) {
          button.dataset.character = name;
          const mine = state.players.find(p => p.id === myUid).character;
          socket.emit('chooseCharacter', mine === choice ? null : choice);
        } else {
          rememberCharacter(choice);
          pickCharacters();
        }
      };
      area.append(button);
    }
    // Keep the edited portrait consistent if clicked again. Restore it when
    // another character is picked. Fresh pages always list the public cast.
    const edited = !lobby && current === meeraId && characterByName(button.dataset.character) === meeraId;
    const shown = edited ? meeraId : i;
    if (!edited && button.dataset.character !== name) button.dataset.character = name;
    button.setAttribute('aria-label', cast[shown]);
    const src = 'art/player' + shown + '.webp';
    if (button.firstChild.getAttribute('src') !== src) button.firstChild.src = src;
    const owner = lobby && state.players.find(p => p.character === i);
    button.disabled = lobby && (owner ? owner.id !== myUid : current !== null);
    button.title = owner ? (owner.id === myUid ? 'Release ' + name : name + ' is taken by ' + owner.name) : cast[shown];
    button.setAttribute('aria-pressed', shown === current);
  });
}

function portrait(player) {
  return 'art/' + (player.anger >= 2 ? 'angry' : 'player') + player.character + '.webp';
}

function meter(value) {
  const labels = ['Calm', 'Annoyed', 'Angry', 'Furious'];
  return `<span class="anger level${value}" role="meter" aria-label="Anger" aria-valuemin="0" aria-valuemax="3"
    aria-valuenow="${value}" aria-valuetext="${labels[value]}" title="Anger: ${labels[value]} (${value}/3). Losing a challenge adds one. Winning removes one.">
    <span>Anger</span><i></i><i></i><i></i></span>`;
}

function renderPlayers() {
  const index = state.players.findIndex(p => p.id === myUid);
  const viewer = state.players[index];
  $('my-face').innerHTML = '<img alt="" src="' + portrait(viewer) + '">';
  $('my-anger').innerHTML = meter(viewer.anger);
  const seats = state.players.slice(index + 1).concat(state.players.slice(0, index));
  const row = $('opponents');
  row.dataset.count = seats.length;
  for (const [id, node] of faces) {
    if (!seats.some(p => p.id === id)) { node.remove(); faces.delete(id); }
  }
  seats.forEach((p, i) => {
    let node = faces.get(p.id);
    if (!node) {
      node = document.createElement('button');
      node.type = 'button';
      node.dataset.id = p.id;
      node.innerHTML = '<span class="actor"><span class="body-art"></span><span class="head-art"></span></span><span class="nameplate"></span>';
      node.onclick = () => {
        targetId = p.id;
        $('gesture-target').textContent = node.title;
        $('gesture-menu').showPopover();
      };
      row.append(node);
      faces.set(p.id, node);
    }
    const offset = i - (seats.length - 1) / 2;
    node.style.setProperty('--side', offset);
    node.style.setProperty('--depth', Math.abs(offset));
    node.style.setProperty('--time', (4 + (p.character % 5) * .62) + 's');
    node.style.setProperty('--delay', -(i * 2 + .5) + 's');
    node.className = 'opp' + (p.isTurn ? ' is-turn' : '') + (p.anger >= 2 ? ' hot' : '');
    node.disabled = !p.connected || state.finished;
    node.title = 'React to ' + p.name;
    node.style.setProperty('--face', 'url("' + portrait(p) + '")');
    const place = state.standings.findIndex(entry => entry.id === p.id) + 1;
    const label = place ? placeLabel(place) : !p.connected ? 'Away' :
      !p.cardCount ? 'Final play' : p.cardCount + (p.cardCount === 1 ? ' card' : ' cards');
    node.setAttribute('aria-label', node.title + ', ' + label + ', anger ' + p.anger + ' of 3');
    node.lastElementChild.innerHTML = `<strong>${escapeHtml(p.name)}</strong><small>${label}</small>${meter(p.anger)}`;
  });
  window.world3D?.sync(viewer, seats, state.pileCount);
  if ((!faces.has(targetId) || faces.get(targetId)?.disabled) && $('gesture-menu').matches(':popover-open')) $('gesture-menu').hidePopover();
}

function animate(el, frames, duration, options = {}) {
  if (!el || reduced.matches) return;
  return el.animate(frames, { duration, easing: 'ease-in-out', ...options });
}

function centerOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function seatPoint(id) {
  if (id === myUid) return centerOf($('hand'));
  const node = faces.get(id);
  if (!node) return centerOf($('pile'));
  const r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height * .7 };
}

// Sample a ballistic arc, then slide a short distance on the cloth.
// Only card backs are sent across the table. The server owns the faces.
function flyBack(from, to, angle, anger, delay, pickup = false) {
  const card = document.createElement('div');
  card.className = 'back in-flight';
  card.setAttribute('aria-hidden', 'true');
  document.body.append(card);
  const frames = [];
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const lift = Math.min(155, distance * .48) * (1 - anger * .19);
  const length = (pickup ? 470 : 540 - anger * 92);
  const travel = pickup ? 1 : .79;
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const height = 4 * t * (1 - t) * lift;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t - height;
    const tilt = pickup ? 52 * (1 - t) : 52 * t;
    const spin = angle + (1 - t) * (angle < 0 ? -1 : 1) * (38 + anger * 32);
    frames.push({ offset: t * travel, transform: `translate3d(${x}px,${y}px,0) perspective(600px) rotateX(${tilt}deg) rotateZ(${spin}deg) scale(${.85 + height / 300})` });
  }
  if (!pickup) frames.push({ transform: `translate(${to.x + (to.x - from.x) * .043}px,${to.y + (to.y - from.y) * .043}px) perspective(600px) rotateX(52deg) rotateZ(${angle}deg) scale(.85)` });
  const flight = animate(card, frames, length, { delay, easing: 'linear', fill: 'both' });
  if (flight) flight.onfinish = () => card.remove();
  else card.remove();
}

function throwCards({ playerId, count, anger }) {
  if (reduced.matches || !state) return;
  if (window.world3D) return window.world3D.play(playerId, count, anger);
  const seat = faces.get(playerId);
  const source = seatPoint(playerId);
  const pile = centerOf($('pile'));
  const selectedCards = [...document.querySelectorAll('.hand .is-selected')];
  const pause = 95 + anger * 42;
  animate(seat?.firstChild, [
    { transform: 'none' },
    { transform: `translateY(-${4 + anger * 3}px) rotateX(-10deg) rotateZ(-4deg)`, offset: .35 },
    { transform: `translateY(7px) scale(${1.05 + anger * .035}) rotateZ(2deg)`, offset: .56 },
    { transform: 'none' },
  ], pause * 3);
  for (let i = 0; i < count; i++) {
    const start = playerId === myUid && selectedCards[i] ? centerOf(selectedCards[i]) : source;
    flyBack(start, { x: pile.x + i * 2, y: pile.y - i }, (i % 2 ? 1 : -1) * (7 + i * 3), anger, pause + i * 23);
  }
  const arrival = pause + (540 - anger * 92) * .79;
  lastThrow = { count, arrival: performance.now() + arrival };
  setTimeout(() => {
    const kick = anger * 2;
    animate($('pile'), [{ transform: 'scale(1.13)' }, { transform: 'scale(1)' }], 260);
    if (anger) animate($('scene'), [{ transform: 'translateY(0)' }, { transform: 'translateY(' + kick + 'px)' },
      { transform: 'translateY(-2px)' }, { transform: 'translateY(0)' }], 165);
  }, arrival);
}

function animateGesture({ sender, target, kind }) {
  const from = state.players.find(p => p.id === sender);
  const to = state.players.find(p => p.id === target);
  const i = gestures.findIndex(item => item[0] === kind);
  if (!from || !to || i < 0) return;
  const gesture = document.createElement('div');
  gesture.className = 'reaction';
  const hand = document.createElement('img');
  hand.src = 'art/gesture' + i + '.webp';
  hand.alt = gestures[i][1];
  const label = document.createElement('span');
  label.textContent = (sender === myUid ? 'You' : from.name) + ' to ' + (target === myUid ? 'you' : to.name);
  if (window.world3D && !reduced.matches) {
    window.world3D.gesture(sender, target, kind);
    label.textContent += ' · ' + gestures[i][1];
    gesture.append(label);
  } else gesture.append(hand, label);
  if (to.character === 12 && to.anger < 2) expressionFor(target, 'scrunch');
  const a = seatPoint(sender), b = seatPoint(target);
  const x = Math.max(80, Math.min(innerWidth - 80, a.x + (b.x - a.x) * .27));
  gesture.style.left = x + 'px';
  gesture.style.top = Math.max(68, a.y - (sender === myUid ? 100 : 14)) + 'px';
  $('gesture-stage').append(gesture);
  const direction = Math.sign(b.x - a.x);
  animate(hand, [{ transform: 'translateY(60%) scale(.3)', opacity: 0 },
    { transform: 'rotate(' + (direction * 18) + 'deg)', opacity: 1, offset: .2 },
    { transform: 'rotate(' + (direction * 26) + 'deg)', opacity: 1, offset: .82 },
    { transform: 'translateY(35%)', opacity: 0 }], 1700);
  const recipient = faces.get(target)?.lastChild || $('my-face');
  animate(recipient, [{ scale: '1' }, { scale: '1.1' }, { scale: '1' }], 800);
  setTimeout(() => gesture.remove(), 1700);
}

function challengeReaction(r) {
  const face = faces.get(r.penaltyId);
  const loser = state.players.find(p => p.id === r.penaltyId);
  if (!loser) return;
  expressionFor(loser.id, loser.character === 12 && r.anger === 1 ? 'pout' : 'angry' + loser.character);
  if (face) {
    animate(face.firstChild, [{ transform: 'none' }, { transform: 'translateZ(-28px) rotateX(-16deg)' },
      { transform: 'rotateZ(4deg)' }, { transform: 'rotateZ(-3deg)' }, { transform: 'none' }], 1120);
  }
  const box = $(r.penaltyId === myUid ? 'pickup-overlay' : 'reveal-overlay');
  box.dataset.result = r.wasBluff ? 'caught' : 'miss';
  const closeup = document.createElement('img');
  closeup.className = 'closeup';
  closeup.alt = '';
  closeup.src = loser.character === 12 && r.anger === 1 ? 'art/pout.webp' : 'art/angry' + loser.character + '.webp';
  box.querySelector('.closeup')?.remove();
  const title = document.createElement('strong');
  title.className = 'verdict-stamp';
  title.textContent = r.wasBluff ? 'Caught!' : 'Wrong call!';
  box.querySelector('.verdict-stamp')?.remove();
  box.firstElementChild.prepend(closeup, title);
  animate(closeup, [
    { scale: '.8', rotate: '-6deg', opacity: 0 },
    { scale: '1.06', rotate: '3deg', opacity: 1 },
    { scale: '1', rotate: '-2deg' }, { rotate: '0deg' }
  ], 470);
  const anger = document.createElement('div');
  anger.className = 'penalty-meter';
  anger.textContent = r.penaltyName + '  ';
  anger.insertAdjacentHTML('beforeend', meter(r.anger));
  box.querySelector('.penalty-meter')?.remove();
  box.firstElementChild.append(anger);
  animate(title, [{ opacity: 0, transform: 'scale(2.2) rotate(-14deg)' }, { opacity: 1, transform: 'scale(.93)' },
    { transform: 'scale(1)' }], 310, { delay: 380, fill: 'backwards' });
}

function flyCardsToSeat(seatId, count) {
  if (reduced.matches) return;
  if (window.world3D) return window.world3D.collect(seatId, count);
  const origin = centerOf($('pile')), target = seatPoint(seatId);
  for (let i = 0; i < Math.min(8, count); i++) flyBack(origin, target, i * 6 - 18, 0, i * 32, true);
}


function expressionFor(id, face) {
  window.world3D?.expression(id, face.startsWith('angry') ? 'angry' : face);
  const node = faces.get(id)?.firstChild;
  const mine = id === myUid && $('my-face').firstChild;
  const src = 'art/' + face + '.webp';
  const owner = node || mine;
  if (!owner) return;
  clearTimeout(owner.restoreExpression);
  if (node) node.style.setProperty('--face', 'url("' + src + '")');
  if (mine) mine.src = src;
  animate(node?.lastChild || mine, [{ rotate: '0deg' }, { rotate: '-5deg' }, { rotate: '0deg' }], 1450);
  owner.restoreExpression = setTimeout(() => {
    node?.style.removeProperty('--face');
    const player = state?.players.find(p => p.id === id);
    if (mine && player) mine.src = portrait(player);
  }, 1600);
}
