const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const STORAGE_KEY = 'voltCasinoDemoUsers';
const SESSION_KEY = 'voltCasinoDemoSession';

const rouletteNumbers = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26
];
const redNumbers = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

const state = {
  user: null,
  mode: 'login',
  game: 'roulette',
  locked: false,
  rouletteChoice: 'red',
  rouletteMultiplier: 2,
  wheelRotation: 0,
  blackjack: null,
  mines: null,
  plinkoRisk: 'low',
  autoDrop: null,
  ballRotation: 0,
};

const sessionStats = {
  roulette: { bets: 0, wagered: 0, returned: 0 },
  blackjack: { bets: 0, wagered: 0, returned: 0 },
  mines: { bets: 0, wagered: 0, returned: 0 },
  plinko: { bets: 0, wagered: 0, returned: 0 },
};

let audioCtx;

function loadUsers() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
}

function saveUsers(users) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
}

function persistUser() {
  if (!state.user) return;
  const users = loadUsers();
  users[state.user.email] = state.user;
  saveUsers(users);
  localStorage.setItem(SESSION_KEY, state.user.email);
}

function money(value) {
  return Math.floor(value).toLocaleString('en-US');
}

function setRoundState(label, message) {
  $('#roundState').textContent = label;
  $('#statusText').textContent = message;
}

function toast(message, type = 'win') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  $('#toastLayer').appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(10px)';
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

function addTicker(game, result, amount, type = 'win') {
  const pill = document.createElement('div');
  pill.className = 'ticker-pill';
  pill.innerHTML = `<span>${game}</span><strong>${result}</strong><span>${amount}</span>`;
  pill.style.borderColor = type === 'win' ? 'rgba(0, 231, 1, .22)' : 'rgba(255, 77, 95, .24)';
  $('#ticker').prepend(pill);
  while ($('#ticker').children.length > 8) $('#ticker').lastElementChild.remove();
}

function updateAccount() {
  $('#userName').textContent = state.user ? state.user.nick : 'Guest';
  $('#balance').textContent = state.user ? money(state.user.balance) : '0';
}

function getBet() {
  const input = $('#betAmount');
  let bet = Math.max(1, Math.floor(Number(input.value) || 1));
  if (state.user && bet > state.user.balance) {
    bet = Math.max(1, Math.floor(state.user.balance));
    toast(`Bet clamped to your balance: ${money(bet)} coins.`, 'loss');
  }
  input.value = bet;
  return bet;
}

function getPotentialMultiplier() {
  if (state.game === 'roulette') return state.rouletteMultiplier;
  if (state.game === 'blackjack') return 2;
  if (state.game === 'mines') return state.mines?.active ? state.mines.multiplier : nextMinesMultiplier(0);
  if (state.game === 'plinko') return Math.max(...getPlinkoMultipliers());
  return 1;
}

function updatePotential() {
  $('#potentialWin').textContent = `${money(getBet() * getPotentialMultiplier())} coins`;
}

function chargeBet() {
  if (state.locked) return null;
  const bet = getBet();
  if (!state.user) return null;
  if (state.user.balance < bet) {
    setRoundState('No balance', 'Not enough demo coins. Claim more demo coins.');
    toast('Not enough demo coins', 'loss');
    return null;
  }
  state.user.balance -= bet;
  sessionStats[state.game].bets += 1;
  sessionStats[state.game].wagered += bet;
  persistUser();
  updateAccount();
  return bet;
}

function payout(amount, game, message, type = 'win') {
  state.user.balance += amount;
  if (sessionStats[state.game]) sessionStats[state.game].returned += amount;
  persistUser();
  updateAccount();
  setRoundState(type === 'win' ? 'Win' : 'Result', message);
  addTicker(game, type === 'win' ? 'WIN' : 'PUSH', `${money(amount)} coins`, type);
  toast(message, type);
}

function lockUi(locked) {
  state.locked = locked;
  $('#playButton').disabled = locked;
}

function setAuthMode(mode) {
  state.mode = mode;
  $$('.segment').forEach((button) => button.classList.toggle('active', button.dataset.mode === mode));
  $('#nickWrap').classList.toggle('hidden', mode !== 'register');
  $('#nick').required = mode === 'register';
  $('#authSubmit').textContent = mode === 'register' ? 'Create account' : 'Enter lobby';
  $('#authMessage').textContent = mode === 'register'
    ? 'New demo accounts start with 2,500 virtual coins.'
    : 'Need an account? Switch to Register.';
}

function handleAuth(event) {
  event.preventDefault();
  const email = $('#email').value.trim().toLowerCase();
  const password = $('#password').value;
  const nick = $('#nick').value.trim() || email.split('@')[0];
  const users = loadUsers();

  if (state.mode === 'register') {
    if (users[email]) {
      $('#authMessage').textContent = 'An account with this email already exists.';
      return;
    }
    state.user = { email, password, nick, balance: 2500 };
    users[email] = state.user;
    saveUsers(users);
    localStorage.setItem(SESSION_KEY, email);
    showCasino();
    setRoundState('Ready', `Welcome ${nick}. Your demo balance is loaded.`);
    return;
  }

  if (!users[email] || users[email].password !== password) {
    $('#authMessage').textContent = 'Wrong email or password.';
    return;
  }

  state.user = users[email];
  localStorage.setItem(SESSION_KEY, email);
  showCasino();
  setRoundState('Ready', `Welcome back, ${state.user.nick}.`);
}

function showCasino() {
  $('#authPanel').classList.add('hidden');
  $('#casino').classList.remove('hidden');
  updateAccount();
  buildMines();
  buildPlinko();
  resetBlackjack();
  seedTicker();
  updatePotential();
}

function switchGame(game) {
  stopAutoDrop();
  state.game = game;
  const labels = { roulette: 'Roulette', blackjack: 'Blackjack', mines: 'Mines', plinko: 'Plinko' };
  $$('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.game === game));
  $$('.game-surface').forEach((panel) => panel.classList.toggle('active', panel.id === game));
  $('#gameBadge').textContent = labels[game];
  $('#playButton').textContent = game === 'mines' ? 'Start game' : game === 'plinko' ? 'Drop ball' : 'Bet';
  setRoundState('Ready', `${labels[game]} selected. Set your bet and play.`);
  updatePotential();
  if (game === 'plinko') buildPlinko();
}

function buildRoulettePockets() {
  const pockets = $('#wheelPockets');
  pockets.innerHTML = '';
  const size = 460;
  const center = size / 2;
  const outer = 216;
  const inner = 118;
  const labelRadius = 169;
  const segment = 360 / rouletteNumbers.length;
  const polar = (radius, angle) => {
    const radians = (angle - 90) * Math.PI / 180;
    return [center + radius * Math.cos(radians), center + radius * Math.sin(radians)];
  };
  const sector = (start, end) => {
    const [x1, y1] = polar(outer, start);
    const [x2, y2] = polar(outer, end);
    const [x3, y3] = polar(inner, end);
    const [x4, y4] = polar(inner, start);
    return `M ${x1} ${y1} A ${outer} ${outer} 0 0 1 ${x2} ${y2} L ${x3} ${y3} A ${inner} ${inner} 0 0 0 ${x4} ${y4} Z`;
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'roulette-svg');

  rouletteNumbers.forEach((number, index) => {
    const start = index * segment - segment / 2;
    const end = start + segment;
    const mid = start + segment / 2;
    const color = rouletteColor(number);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', sector(start, end));
    path.setAttribute('class', `wheel-pocket-svg ${color}`);
    path.dataset.index = index;
    path.dataset.number = number;
    svg.appendChild(path);

    const [tx, ty] = polar(labelRadius, mid);
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', tx);
    text.setAttribute('y', ty);
    text.setAttribute('class', 'wheel-pocket-label');
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'middle');
    text.setAttribute('transform', `rotate(${mid + 90} ${tx} ${ty})`);
    text.textContent = number;
    svg.appendChild(text);
  });
  pockets.appendChild(svg);
}

function buildRouletteTable() {
  const table = $('#rouletteTable');
  table.innerHTML = '';
  const zero = document.createElement('button');
  zero.type = 'button';
  zero.className = 'table-cell zero green';
  zero.textContent = '0';
  zero.addEventListener('click', () => selectRouletteBet('straight-0', 35, zero));
  table.appendChild(zero);

  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 12; col += 1) {
      const number = (12 - col) * 3 - (2 - row);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `table-cell ${rouletteColor(number)}`;
      cell.textContent = number;
      cell.addEventListener('click', () => selectRouletteBet(`straight-${number}`, 35, cell));
      table.appendChild(cell);
    }
  }

  [
    ['1-18', 'low'], ['Even', 'even'], ['Red', 'red'],
    ['Black', 'black'], ['Odd', 'odd'], ['19-36', 'high'],
  ].forEach(([label, choice]) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'table-cell outside';
    cell.textContent = label;
    cell.addEventListener('click', () => selectRouletteBet(choice, 2, cell));
    table.appendChild(cell);
  });
}

function selectRouletteBet(choice, multiplier, source) {
  state.rouletteChoice = choice;
  state.rouletteMultiplier = multiplier;
  $$('#rouletteChoices .chip').forEach((item) => item.classList.toggle('active', item.dataset.choice === choice));
  $$('.table-cell').forEach((cell) => cell.classList.toggle('selected', cell === source));
  updatePotential();
}

function highlightRoulettePocket(index) {
  $$('.wheel-pocket-svg').forEach((pocket) => pocket.classList.remove('winner'));
  $$('.table-cell').forEach((cell) => cell.classList.remove('hot-number'));
  const pocket = $(`.wheel-pocket-svg[data-index="${index}"]`);
  if (pocket) pocket.classList.add('winner');
  const number = rouletteNumbers[index];
  $$('.table-cell').forEach((cell) => {
    if (cell.textContent === String(number)) cell.classList.add('hot-number');
  });
  setTimeout(() => {
    pocket?.classList.remove('winner');
    $$('.table-cell').forEach((cell) => cell.classList.remove('hot-number'));
  }, 1600);
}

function rouletteColor(number) {
  if (number === 0) return 'green';
  return redNumbers.has(number) ? 'red' : 'black';
}

function rouletteWins(number) {
  const choice = state.rouletteChoice;
  if (choice.startsWith('straight-')) return number === Number(choice.split('-')[1]);
  if (choice === 'zero') return number === 0;
  if (number === 0) return false;
  if (choice === 'red' || choice === 'black') return rouletteColor(number) === choice;
  if (choice === 'even') return number % 2 === 0;
  if (choice === 'odd') return number % 2 === 1;
  if (choice === 'low') return number >= 1 && number <= 18;
  if (choice === 'high') return number >= 19 && number <= 36;
  return false;
}

function spinRoulette() {
  const bet = chargeBet();
  if (!bet) return;
  lockUi(true);
  const number = rouletteNumbers[Math.floor(Math.random() * rouletteNumbers.length)];
  const index = rouletteNumbers.indexOf(number);
  const segment = 360 / rouletteNumbers.length;
  const target = 360 - (index * segment + segment / 2);
  const current = ((state.wheelRotation % 360) + 360) % 360;
  const delta = (target - current + 360) % 360;
  state.wheelRotation += (5 + Math.floor(Math.random() * 3)) * 360 + delta;
  const ballTrack = $('#rouletteBallTrack');
  const ball = $('#rouletteBall');

  $('#wheel').style.transition = 'transform 7.2s cubic-bezier(.18, .82, .22, 1)';
  $('#wheel').style.transform = `rotate(${state.wheelRotation}deg)`;
  ballTrack.style.transition = 'none';
  ballTrack.style.transform = 'rotate(0deg)';
  ball.style.transform = '';
  ball.className = 'roulette-ball orbiting-fast';
  $('#rouletteNumber').textContent = '--';
  $('#rouletteColor').textContent = 'Spinning';
  setRoundState('Spinning', 'The ball is orbiting the outer track.');

  setTimeout(() => {
    ball.classList.remove('orbiting-fast');
    ball.classList.add('orbiting-slow');
    setRoundState('Spinning', 'The ball is losing speed and dropping inward.');
  }, 3600);

  setTimeout(() => {
    const pocketAngle = index * segment + segment / 2;
    ball.classList.remove('orbiting-slow');
    ball.classList.add('settling');
    ballTrack.style.transition = 'transform .7s ease-out';
    ballTrack.style.transform = `rotate(${-pocketAngle}deg)`;
    ball.style.transform = 'translateX(92px)';
    setRoundState('Settling', 'The ball is bouncing into a pocket.');
  }, 6100);

  setTimeout(() => {
    const color = rouletteColor(number);
    lockUi(false);
    ball.className = 'roulette-ball';
    highlightRoulettePocket(index);
    $('#rouletteNumber').textContent = number;
    $('#rouletteColor').textContent = color;
    addRouletteHistory(number, color);
    if (rouletteWins(number)) {
      payout(bet * state.rouletteMultiplier, 'Roulette', `${number} ${color}. Paid ${state.rouletteMultiplier}x.`);
    } else {
      setRoundState('Loss', `${number} ${color}. No payout this round.`);
      addTicker('Roulette', `${number} ${color}`, `-${money(bet)}`, 'loss');
      toast(`${number} ${color}. Try again.`, 'loss');
    }
  }, 7400);
}

function addRouletteHistory(number, color) {
  const dot = document.createElement('span');
  dot.className = `result-dot ${color}`;
  dot.textContent = number;
  $('#rouletteHistory').prepend(dot);
  while ($('#rouletteHistory').children.length > 18) $('#rouletteHistory').lastElementChild.remove();
}

const suits = ['S', 'H', 'D', 'C'];
const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function makeDeck() {
  const deck = [];
  suits.forEach((suit) => ranks.forEach((rank) => deck.push({ suit, rank })));
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function drawCard() {
  if (!state.blackjack.deck.length) state.blackjack.deck = makeDeck();
  return state.blackjack.deck.pop();
}

function scoreHand(cards) {
  let score = 0;
  let aces = 0;
  cards.forEach((card) => {
    if (card.rank === 'A') {
      aces += 1;
      score += 11;
    } else if (['J', 'Q', 'K'].includes(card.rank)) {
      score += 10;
    } else {
      score += Number(card.rank);
    }
  });
  while (score > 21 && aces) {
    score -= 10;
    aces -= 1;
  }
  return score;
}

function suitSymbol(suit) {
  return { S: '\u2660', H: '\u2665', D: '\u2666', C: '\u2663' }[suit] || suit;
}

function showBlackjackResult(label, type = 'win') {
  const overlay = $('#blackjackResult');
  overlay.textContent = label;
  overlay.className = `round-overlay ${type}`;
  overlay.classList.remove('hidden');
  clearTimeout(showBlackjackResult.timer);
  showBlackjackResult.timer = setTimeout(() => overlay.classList.add('hidden'), 1800);
}

function isNatural(cards) {
  return cards.length === 2 && scoreHand(cards) === 21;
}

function renderCards(container, cards, hideFirst = false) {
  container.innerHTML = '';
  cards.forEach((card, index) => {
    const el = document.createElement('div');
    const red = card.suit === 'H' || card.suit === 'D';
    const hidden = hideFirst && index === 0;
    const symbol = suitSymbol(card.suit);
    el.className = `card ${red ? 'red-card' : ''} ${hidden ? 'back' : ''} dealing`;
    el.dataset.corner = hidden ? '' : `${card.rank}${symbol}`;
    if (!hidden) {
      el.innerHTML = `<span class="card-rank">${card.rank}</span><span class="card-suit">${symbol}</span>`;
    }
    container.appendChild(el);
    setTimeout(() => {
      el.classList.remove('dealing');
      el.classList.add('dealt');
    }, index * 130 + 30);
  });
}

function renderBlackjack(hideDealer = false) {
  const bj = state.blackjack;
  renderCards($('#dealerCards'), bj.dealer, hideDealer && bj.active);
  renderCards($('#playerCards'), bj.player);
  $('#dealerScore').textContent = hideDealer && bj.active ? '?' : scoreHand(bj.dealer);
  $('#playerScore').textContent = scoreHand(bj.player);
  $('#hitButton').disabled = !bj.active;
  $('#standButton').disabled = !bj.active;
  $('#doubleButton').disabled = !bj.active || bj.player.length !== 2 || state.user.balance < bj.bet;
}

function resetBlackjack() {
  state.blackjack = { active: false, bet: 0, deck: makeDeck(), dealer: [], player: [] };
  $('#blackjackResult').classList.add('hidden');
  renderBlackjack(false);
}

function startBlackjack() {
  const bet = chargeBet();
  if (!bet) return;
  state.blackjack = { active: true, bet, deck: makeDeck(), dealer: [], player: [] };
  state.blackjack.player.push(drawCard(), drawCard());
  state.blackjack.dealer.push(drawCard(), drawCard());
  renderBlackjack(true);
  setRoundState('Dealt', 'Hit, stand, or double.');

  if (isNatural(state.blackjack.player)) {
    setTimeout(() => finishBlackjack(), 520);
  }
}

function hitBlackjack() {
  const bj = state.blackjack;
  if (!bj?.active) return setRoundState('Ready', 'Place a blackjack bet first.');
  bj.player.push(drawCard());
  renderBlackjack(true);
  if (scoreHand(bj.player) > 21) {
    bj.active = false;
    renderBlackjack(false);
    setRoundState('Bust', 'Player bust. Dealer wins.');
    addTicker('Blackjack', 'BUST', `-${money(bj.bet)}`, 'loss');
    showBlackjackResult('BUST', 'bust');
    toast('Bust. Dealer wins.', 'loss');
  }
}

function doubleBlackjack() {
  const bj = state.blackjack;
  if (!bj?.active || bj.player.length !== 2) return;
  if (state.user.balance < bj.bet) return toast('Not enough balance to double.', 'loss');
  state.user.balance -= bj.bet;
  sessionStats.blackjack.wagered += bj.bet;
  bj.bet *= 2;
  persistUser();
  updateAccount();
  bj.player.push(drawCard());
  finishBlackjack();
}

function finishBlackjack() {
  const bj = state.blackjack;
  if (!bj?.active) return setRoundState('Ready', 'Place a blackjack bet first.');
  bj.active = false;

  while (scoreHand(bj.dealer) < 17) bj.dealer.push(drawCard());
  const player = scoreHand(bj.player);
  const dealer = scoreHand(bj.dealer);
  renderBlackjack(false);

  if (player > 21) {
    setRoundState('Bust', 'Player bust. Dealer wins.');
    addTicker('Blackjack', 'BUST', `-${money(bj.bet)}`, 'loss');
    showBlackjackResult('BUST', 'bust');
    return;
  }
  if (isNatural(bj.player) && !isNatural(bj.dealer)) {
    showBlackjackResult('BLACKJACK', 'win');
    return payout(Math.floor(bj.bet * 2.5), 'Blackjack', 'Natural blackjack. Paid 3:2.');
  }
  if (dealer > 21 || player > dealer) {
    showBlackjackResult('WIN', 'win');
    return payout(bj.bet * 2, 'Blackjack', `${player} beats ${dealer}.`);
  }
  if (player === dealer) {
    showBlackjackResult('PUSH', 'push');
    return payout(bj.bet, 'Blackjack', `Push at ${player}. Stake returned.`, 'push');
  }
  setRoundState('Loss', `Dealer ${dealer} beats ${player}.`);
  addTicker('Blackjack', `${dealer}-${player}`, `-${money(bj.bet)}`, 'loss');
  showBlackjackResult('LOSE', 'loss');
  toast(`Dealer ${dealer} beats ${player}.`, 'loss');
}

function combination(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i += 1) result = result * (n - k + i) / i;
  return result;
}

function minesMultiplier(mines, revealed) {
  if (revealed <= 0) return 1;
  const safe = 25 - mines;
  const probability = combination(safe, revealed) / combination(25, revealed);
  return Math.max(1.01, 0.99 / probability);
}

function nextMinesMultiplier(revealed = state.mines?.revealed.size || 0) {
  const mines = Math.min(24, Math.max(1, Number($('#mineCount')?.value) || 5));
  return minesMultiplier(mines, revealed + 1);
}

function updateMinesStats() {
  const game = state.mines;
  const revealed = game?.revealed.size || 0;
  const mineCount = Number($('#mineCount').value) || 5;
  const current = game?.active ? game.multiplier : 1;
  $('#mineMultiplier').textContent = `${current.toFixed(2)}x`;
  $('#nextMineMultiplier').textContent = `${minesMultiplier(mineCount, revealed + 1).toFixed(2)}x`;
  $('#safePicks').textContent = revealed;
  updatePotential();
}

function buildMines() {
  const grid = $('#minesGrid');
  grid.innerHTML = '';
  for (let i = 0; i < 25; i += 1) {
    const cell = document.createElement('button');
    cell.className = 'mine-cell';
    cell.dataset.index = i;
    cell.type = 'button';
    cell.disabled = true;
    cell.addEventListener('click', () => revealMineCell(i));
    grid.appendChild(cell);
  }
  state.mines = { active: false, bet: 0, mines: new Set(), revealed: new Set(), multiplier: 1 };
  updateMinesStats();
}

function startMines() {
  const bet = chargeBet();
  if (!bet) return;
  const count = Math.min(24, Math.max(1, Number($('#mineCount').value) || 5));
  $('#mineCount').value = count;
  const mines = new Set();
  while (mines.size < count) mines.add(Math.floor(Math.random() * 25));
  state.mines = { active: true, bet, mines, revealed: new Set(), multiplier: 1 };
  $$('.mine-cell').forEach((cell) => {
    cell.textContent = '';
    cell.disabled = false;
    cell.className = 'mine-cell';
  });
  updateMinesStats();
  setRoundState('Live', 'Reveal safe gems or cash out before hitting a mine.');
}

function revealMineCell(index) {
  const game = state.mines;
  if (!game?.active) return setRoundState('Ready', 'Start a Mines round first.');
  if (game.revealed.has(index)) return;
  const cell = $(`.mine-cell[data-index="${index}"]`);

  if (game.mines.has(index)) {
    cell.textContent = '\u{1F4A3}';
    cell.classList.add('boom');
    game.active = false;
    revealAllMines();
    $$('.mine-cell').forEach((tile) => { tile.disabled = true; });
    setRoundState('Mine hit', 'The round ended. Your stake was lost.');
    addTicker('Mines', 'MINE', `-${money(game.bet)}`, 'loss');
    toast('Mine hit. Round ended.', 'loss');
    return;
  }

  game.revealed.add(index);
  game.multiplier = minesMultiplier(game.mines.size, game.revealed.size);
  cell.textContent = '\u{1F48E}';
  cell.classList.add('safe');
  cell.disabled = true;
  updateMinesStats();
  setRoundState('Safe', `Cashout is now ${money(game.bet * game.multiplier)} coins.`);

  if (game.revealed.size === 25 - game.mines.size) cashoutMines();
}

function revealAllMines() {
  state.mines.mines.forEach((index) => {
    const cell = $(`.mine-cell[data-index="${index}"]`);
    cell.textContent = '\u{1F4A3}';
    cell.classList.add('boom');
  });
  $$('.mine-cell:not(.boom):not(.safe)').forEach((cell) => cell.classList.add('dimmed'));
}

function cashoutMines() {
  const game = state.mines;
  if (!game?.active) return setRoundState('Ready', 'No active Mines round.');
  const amount = Math.floor(game.bet * game.multiplier);
  game.active = false;
  $$('.mine-cell').forEach((cell) => { cell.disabled = true; });
  payout(amount, 'Mines', `Cashed out at ${game.multiplier.toFixed(2)}x.`);
}

function autoPickMine() {
  const game = state.mines;
  if (!game?.active) {
    toast('Start a Mines round first.', 'loss');
    return;
  }
  const unrevealedSafe = [];
  for (let i = 0; i < 25; i += 1) {
    if (!game.revealed.has(i) && !game.mines.has(i)) unrevealedSafe.push(i);
  }
  if (!unrevealedSafe.length) {
    cashoutMines();
    return;
  }
  const randomIndex = unrevealedSafe[Math.floor(Math.random() * unrevealedSafe.length)];
  revealMineCell(randomIndex);
}

const basePlinko = {
  low: [5.6, 2.1, 1.1, 1, .5, .5, .5, .7, .9, .7, .5, .5, .5, 1, 1.1, 2.1, 5.6],
  medium: [13, 3, 1.3, .7, .4, .3, .4, .7, 1.5, .7, .4, .3, .4, .7, 1.3, 3, 13],
  high: [29, 4, 1.5, .3, .2, .2, .2, .3, 4, .3, .2, .2, .2, .3, 1.5, 4, 29],
};

function getRows() {
  const input = $('#plinkoRows');
  const rows = Math.min(16, Math.max(8, Number(input.value) || 12));
  input.value = rows;
  return rows;
}

function getPlinkoMultipliers() {
  const rows = getRows();
  const full = basePlinko[state.plinkoRisk];
  const count = rows + 1;
  const start = Math.floor((full.length - count) / 2);
  return full.slice(start, start + count);
}

function buildPlinko() {
  const board = $('#plinkoBoard');
  board.querySelectorAll('.peg').forEach((peg) => peg.remove());
  const rows = getRows();
  const boardWidth = board.clientWidth || 800;
  const top = 74;
  const bottom = 480;
  const rowGap = (bottom - top) / rows;
  const colGap = Math.min(48, boardWidth / (rows + 4));

  for (let row = 0; row < rows; row += 1) {
    const count = row + 3;
    for (let col = 0; col < count; col += 1) {
      const peg = document.createElement('span');
      peg.className = 'peg';
      peg.dataset.row = row;
      peg.dataset.col = col;
      peg.style.left = `calc(50% + ${(col - (count - 1) / 2) * colGap}px)`;
      peg.style.top = `${top + row * rowGap}px`;
      board.appendChild(peg);
    }
  }
  renderBins();
  updatePotential();
}

function renderBins() {
  const bins = $('#plinkoBins');
  const multipliers = getPlinkoMultipliers();
  bins.style.gridTemplateColumns = `repeat(${multipliers.length}, 1fr)`;
  bins.innerHTML = '';
  multipliers.forEach((multi) => {
    const bin = document.createElement('span');
    bin.className = `bin ${multi >= 4 ? 'hot' : ''}`;
    bin.textContent = `${multi}x`;
    bins.appendChild(bin);
  });
}

function weightedPlinkoIndex(rows) {
  let index = 0;
  for (let i = 0; i < rows; i += 1) {
    if (Math.random() > 0.5) index += 1;
  }
  return index;
}

function makePlinkoDirections(rows, index) {
  const directions = Array.from({ length: index }, () => 1)
    .concat(Array.from({ length: rows - index }, () => -1));
  for (let i = directions.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [directions[i], directions[j]] = [directions[j], directions[i]];
  }
  return directions;
}

function playPlinkoSound(type) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === 'peg') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600 + Math.random() * 300, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.12);
    } else if (type === 'drop') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(400, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(200, audioCtx.currentTime + 0.3);
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.3);
    } else if (type === 'land') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, audioCtx.currentTime + 0.4);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.4);
    }
  } catch (_) {
    // Audio is optional and may be blocked by browser settings.
  }
}

function playPlinko() {
  const bet = chargeBet();
  if (!bet) {
    if (state.autoDrop) stopAutoDrop();
    return;
  }
  lockUi(true);
  const rows = getRows();
  const multipliers = getPlinkoMultipliers();
  const board = $('#plinkoBoard');
  const ball = $('#plinkoBall');
  ball.getAnimations().forEach((animation) => animation.cancel());
  const boardRect = board.getBoundingClientRect();
  const boardWidth = boardRect.width;
  const boardHeight = boardRect.height - 64;
  const topMargin = 68;
  const rowGap = (boardHeight - topMargin - 48) / rows;
  const pegs = [];
  for (let row = 0; row < rows; row += 1) {
    const count = row + 3;
    const colGap = Math.min(46, boardWidth / (count + 1));
    for (let col = 0; col < count; col += 1) {
      pegs.push({
        x: boardWidth / 2 + (col - (count - 1) / 2) * colGap,
        y: topMargin + row * rowGap,
        row,
      });
    }
  }

  const directions = [];
  let finalBinIndex = 0;
  for (let i = 0; i < rows; i += 1) {
    const direction = Math.random() < 0.5 ? -1 : 1;
    directions.push(direction);
    if (direction === 1) finalBinIndex += 1;
  }

  let bx = boardWidth / 2;
  let by = 18;
  let vx = 0;
  let vy = 0;
  const gravity = 0.115;
  const bounceDamping = 0.5;
  let currentRow = 0;
  let finished = false;

  ball.classList.add('dropping');
  ball.style.transition = 'none';
  ball.style.left = `${bx}px`;
  ball.style.top = `${by}px`;
  ball.style.display = 'block';
  playPlinkoSound('drop');
  setRoundState('Dropping', 'Ball is falling through the pegs.');

  function animateBall() {
    if (finished) return;
    vy += gravity;
    by += vy;
    bx += vx;
    vx *= 0.982;

    if (currentRow < rows) {
      const rowPegs = pegs.filter((peg) => peg.row === currentRow);
      for (const peg of rowPegs) {
        const dx = bx - peg.x;
        const dy = by - peg.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 13) {
          vx = directions[currentRow] * (1.6 + Math.random() * 1.25);
          vy = Math.max(1.1, -vy * bounceDamping + 1.35);
          by = peg.y + 13;
          currentRow += 1;
          playPlinkoSound('peg');
          const nearest = [...board.querySelectorAll(`.peg[data-row="${currentRow - 1}"]`)]
            .sort((a, b) => Math.abs(parseFloat(a.style.top) - peg.y) - Math.abs(parseFloat(b.style.top) - peg.y))[0];
          nearest?.classList.add('peg-hit');
          setTimeout(() => nearest?.classList.remove('peg-hit'), 180);
          break;
        }
      }
    }

    bx = Math.max(12, Math.min(boardWidth - 12, bx));

    if (by >= boardHeight - 18 || currentRow >= rows) {
      finished = true;
      const binWidth = boardWidth / multipliers.length;
      const binX = (finalBinIndex + 0.5) * binWidth;
      ball.style.transition = 'left .34s ease, top .34s ease';
      ball.style.left = `${binX}px`;
      ball.style.top = `${boardHeight - 16}px`;
      playPlinkoSound('land');
      setTimeout(() => settlePlinko(finalBinIndex, multipliers[finalBinIndex], bet), 420);
      return;
    }

    ball.style.left = `${bx}px`;
    ball.style.top = `${by}px`;
    requestAnimationFrame(animateBall);
  }

  requestAnimationFrame(animateBall);
}

function settlePlinko(index, multi, bet) {
  lockUi(false);
  $('#plinkoBall').classList.remove('dropping');
  const bins = $$('.bin');
  bins.forEach((bin) => bin.classList.remove('hit'));
  if (bins[index]) bins[index].classList.add('hit');
  const amount = Math.floor(bet * multi);
  if (amount > 0) {
    payout(amount, 'Plinko', `Landed on ${multi}x for ${money(amount)} coins.`, multi >= 1 ? 'win' : 'push');
  } else {
    setRoundState('Result', `Landed on ${multi}x. No payout.`);
    addTicker('Plinko', `${multi}x`, `-${money(bet)}`, 'loss');
  }
}

function stopAutoDrop() {
  if (!state.autoDrop) return;
  clearInterval(state.autoDrop);
  state.autoDrop = null;
  $('#autoDropButton')?.classList.remove('active');
  if ($('#autoDropButton')) $('#autoDropButton').textContent = 'Autodrop';
}

function toggleAutoDrop() {
  if (state.autoDrop) {
    stopAutoDrop();
    return;
  }
  if (state.game !== 'plinko') switchGame('plinko');
  $('#autoDropButton').classList.add('active');
  $('#autoDropButton').textContent = 'Stop auto';
  playPlinko();
  state.autoDrop = setInterval(() => {
    if (!state.locked && state.game === 'plinko') playPlinko();
  }, 4700);
}

function playCurrentGame() {
  if (state.game === 'roulette') spinRoulette();
  if (state.game === 'blackjack') startBlackjack();
  if (state.game === 'mines') startMines();
  if (state.game === 'plinko') playPlinko();
}

function seedTicker() {
  if ($('#ticker').children.length) return;
  [
    ['Mines', '2.48x', '124 coins'],
    ['Plinko', '4x', '200 coins'],
    ['Roulette', 'Red', '50 coins'],
    ['Blackjack', '21', '75 coins'],
  ].forEach(([game, result, amount]) => addTicker(game, result, amount));
}

function openStats() {
  const grid = $('#statsGrid');
  grid.innerHTML = '';
  const games = ['roulette', 'blackjack', 'mines', 'plinko'];
  const labels = { roulette: 'Roulette', blackjack: 'Blackjack', mines: 'Mines', plinko: 'Plinko' };
  games.forEach((game) => {
    const s = sessionStats[game];
    const profit = s.returned - s.wagered;
    const profitLabel = profit >= 0 ? `+${money(profit)}` : money(profit);
    const profitClass = profit >= 0 ? 'stat-positive' : 'stat-negative';
    const rtp = s.wagered > 0 ? ((s.returned / s.wagered) * 100).toFixed(1) : '0.0';
    grid.innerHTML += `
      <div class="stat-card">
        <div class="stat-game">${labels[game]}</div>
        <div class="stat-row"><span>Rounds played</span><strong>${s.bets}</strong></div>
        <div class="stat-row"><span>Total wagered</span><strong>${money(s.wagered)} coins</strong></div>
        <div class="stat-row"><span>Total returned</span><strong>${money(s.returned)} coins</strong></div>
        <div class="stat-row"><span>RTP</span><strong>${rtp}%</strong></div>
        <div class="stat-row profit"><span>Net profit/loss</span><strong class="${profitClass}">${profitLabel} coins</strong></div>
      </div>
    `;
  });
  $('#statsModal').classList.remove('hidden');
}

function redeemPromoCode() {
  const code = $('#promoCode').value.trim().toUpperCase();
  if (code === 'HAJS') {
    state.user.balance += 10000;
    persistUser();
    updateAccount();
    toast('Promo code applied! +10,000 coins added.', 'win');
    addTicker('Promo', 'HAJS', '+10,000 coins', 'win');
    $('#promoCode').value = '';
  } else {
    toast('Invalid promo code.', 'loss');
  }
}

function setupAmbient() {
  const canvas = $('#ambientCanvas');
  const ctx = canvas.getContext('2d');
  const dots = Array.from({ length: 68 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: Math.random() * 1.8 + .5,
    s: Math.random() * .25 + .05,
    c: Math.random() > .5 ? '0, 231, 1' : '47, 128, 237',
  }));

  function resize() {
    canvas.width = Math.floor(innerWidth * devicePixelRatio);
    canvas.height = Math.floor(innerHeight * devicePixelRatio);
  }

  function frame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dots.forEach((dot) => {
      dot.y -= dot.s / innerHeight;
      if (dot.y < -.02) {
        dot.y = 1.02;
        dot.x = Math.random();
      }
      ctx.beginPath();
      ctx.fillStyle = `rgba(${dot.c}, .45)`;
      ctx.arc(dot.x * canvas.width, dot.y * canvas.height, dot.r * devicePixelRatio, 0, Math.PI * 2);
      ctx.fill();
    });
    requestAnimationFrame(frame);
  }

  resize();
  addEventListener('resize', resize);
  frame();
}

function boot() {
  setupAmbient();
  buildRoulettePockets();
  buildRouletteTable();
  $$('.segment').forEach((button) => button.addEventListener('click', () => setAuthMode(button.dataset.mode)));
  $('#authForm').addEventListener('submit', handleAuth);
  $$('.nav-item').forEach((button) => button.addEventListener('click', () => switchGame(button.dataset.game)));
  $('#playButton').addEventListener('click', playCurrentGame);
  $('#betAmount').addEventListener('input', updatePotential);
  $('#halfBet').addEventListener('click', () => {
    $('#betAmount').value = Math.max(1, Math.floor(getBet() / 2));
    updatePotential();
  });
  $('#doubleBet').addEventListener('click', () => {
    $('#betAmount').value = getBet() * 2;
    updatePotential();
  });
  $('#redeemPromo').addEventListener('click', redeemPromoCode);
  $('#promoCode').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      redeemPromoCode();
    }
  });
  $('#statsButton').addEventListener('click', openStats);
  $('#closeStats').addEventListener('click', () => $('#statsModal').classList.add('hidden'));
  $('#statsModal').addEventListener('click', (event) => {
    if (event.target === $('#statsModal')) $('#statsModal').classList.add('hidden');
  });
  $('#logoutButton').addEventListener('click', () => {
    localStorage.removeItem(SESSION_KEY);
    location.reload();
  });

  $$('#rouletteChoices .chip').forEach((button) => {
    button.addEventListener('click', () => {
      state.rouletteChoice = button.dataset.choice;
      state.rouletteMultiplier = Number(button.dataset.multi);
      $$('#rouletteChoices .chip').forEach((item) => item.classList.toggle('active', item === button));
      $$('.table-cell').forEach((cell) => cell.classList.remove('selected'));
      updatePotential();
    });
  });
  $('#hitButton').addEventListener('click', hitBlackjack);
  $('#standButton').addEventListener('click', finishBlackjack);
  $('#doubleButton').addEventListener('click', doubleBlackjack);
  $('#autoMineButton').addEventListener('click', autoPickMine);
  $('#cashoutMines').addEventListener('click', cashoutMines);
  $('#mineCount').addEventListener('input', updateMinesStats);
  $('#plinkoRows').addEventListener('input', buildPlinko);
  $('#autoDropButton').addEventListener('click', toggleAutoDrop);
  $$('#plinkoRisk .chip').forEach((button) => {
    button.addEventListener('click', () => {
      state.plinkoRisk = button.dataset.risk;
      $$('#plinkoRisk .chip').forEach((item) => item.classList.toggle('active', item === button));
      buildPlinko();
    });
  });
  addEventListener('resize', () => {
    if (state.game === 'plinko') buildPlinko();
  });

  const session = localStorage.getItem(SESSION_KEY);
  const users = loadUsers();
  if (session && users[session]) {
    state.user = users[session];
    showCasino();
  } else {
    seedTicker();
  }
}

boot();
