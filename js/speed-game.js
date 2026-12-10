/**
 * MindArcade - speed-game.js
 * -----------------------------------------------------------------------------
 * Game 1: "Speed Tap" (gameId 'speed-tap').
 * Round flow: choose difficulty -> Start -> 3-2-1 countdown -> targets spawn
 * inside the arena, glide between random positions (CSS transition) and vanish
 * after a short lifetime -> timer reaches 0 (or Stop) -> result is saved with
 * recordGameActivity() and a summary is rendered.
 *
 * Target types: normal (+points), gold (x3 points), bomb (-points, ends streak).
 * Every 5 hits in a row raise the streak multiplier (max x3).
 * Depends on ../js/storage.js (must be loaded first).
 */

/** Values sent to recordGameActivity (shared with partner 2's lobby). */
const GAME_ID = 'speed-tap';
const GAME_NAME = 'Speed Tap';
const AUTH_URL = './auth.html';

/**
 * Difficulty settings.
 * durationSec  - round length (timer)
 * spawnMs      - how often a new target is created (setInterval)
 * lifeMs       - how long a target stays before vanishing
 * moveMs       - time between moves = CSS transition duration (speed)
 * size         - target diameter in px
 * points       - points per normal hit
 * maxTargets   - max targets on screen at once
 * goldChance / bombChance - probability of a special target
 * missPenalty  - points lost when clicking empty arena
 */
const DIFFICULTIES = {
  easy:   { label: 'קל',    durationSec: 30, spawnMs: 1000, lifeMs: 2400, moveMs: 1300, size: 72, points: 10, maxTargets: 3, goldChance: 0.08, bombChance: 0,    missPenalty: 0 },
  medium: { label: 'בינוני', durationSec: 25, spawnMs: 750,  lifeMs: 1800, moveMs: 950,  size: 58, points: 15, maxTargets: 4, goldChance: 0.10, bombChance: 0.15, missPenalty: 2 },
  hard:   { label: 'קשה',   durationSec: 20, spawnMs: 520,  lifeMs: 1300, moveMs: 650,  size: 46, points: 25, maxTargets: 6, goldChance: 0.12, bombChance: 0.22, missPenalty: 5 }
};

/** Hits in a row needed for each multiplier step, and the max multiplier. */
const STREAK_STEP = 5;
const MAX_MULTIPLIER = 3;
/** How many past rounds to list in the side panel. */
const HISTORY_SIZE = 5;

/* ---------- DOM references ---------- */
const arena = document.getElementById('arena');
const overlayText = document.getElementById('overlayText');
const countdownEl = document.getElementById('countdown');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const playAgainBtn = document.getElementById('playAgainBtn');
const logoutBtn = document.getElementById('logoutBtn');
const difficultyGroup = document.getElementById('difficultyGroup');
const scoreValue = document.getElementById('scoreValue');
const timeValue = document.getElementById('timeValue');
const hitsValue = document.getElementById('hitsValue');
const comboValue = document.getElementById('comboValue');
const timeBar = document.getElementById('timeBar');
const summaryEl = document.getElementById('summary');
const historyList = document.getElementById('historyList');

/**
 * Current round state.
 * phase: 'idle' | 'countdown' | 'playing' | 'ended'
 * targets: Map<HTMLElement, {moveTimer, lifeTimer}> of live targets
 */
const state = {
  phase: 'idle',
  difficulty: 'easy',
  score: 0,
  hits: 0,
  misses: 0,
  streak: 0,
  timeLeft: 0,
  startedAt: 0,
  tickTimer: null,
  spawnTimer: null,
  countdownTimer: null,
  targets: new Map()
};

/* =============================================================================
 * Helpers
 * ========================================================================== */

/** @returns {Object} the settings of the selected difficulty. */
function config() {
  return DIFFICULTIES[state.difficulty];
}

/** @returns {string} the difficulty chosen in the radio group. */
function getSelectedDifficulty() {
  const checked = document.querySelector('input[name="difficulty"]:checked');
  return checked && DIFFICULTIES[checked.value] ? checked.value : 'easy';
}

/** @returns {number} current streak multiplier (1..MAX_MULTIPLIER). */
function getMultiplier() {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(state.streak / STREAK_STEP));
}

/** Random integer in [min, max]. */
function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Random top-left position that keeps a target of the given size inside the arena.
 * @param {number} size
 * @returns {{x:number, y:number}}
 */
function randomPosition(size) {
  return {
    x: randomInt(0, Math.max(0, arena.clientWidth - size)),
    y: randomInt(0, Math.max(0, arena.clientHeight - size))
  };
}

/**
 * Briefly adds a CSS class to an element to replay a short animation.
 * @param {HTMLElement} el
 * @param {string} className
 * @param {number} ms
 */
function flashClass(el, className, ms = 200) {
  el.classList.remove(className);
  void el.offsetWidth; // force reflow so the animation restarts
  el.classList.add(className);
  setTimeout(() => el.classList.remove(className), ms);
}

/**
 * Shows a floating "+10"/"-5" label at a point inside the arena.
 * @param {number} x
 * @param {number} y
 * @param {string} text
 * @param {'plus'|'gold'|'minus'} kind
 */
function showFloatingText(x, y, text, kind) {
  const el = document.createElement('span');
  el.className = 'float-text ' + kind;
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  arena.appendChild(el);
  setTimeout(() => el.remove(), 800);
}

/** Formats an ISO timestamp as a short local date/time. */
function formatTime(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' }) + ' ' +
         d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
}

/* =============================================================================
 * DOM rendering
 * ========================================================================== */

/** Updates the HUD (score, time, hits, multiplier, time bar). */
function renderHud() {
  scoreValue.textContent = state.score;
  timeValue.textContent = state.timeLeft;
  hitsValue.textContent = state.hits;
  comboValue.textContent = 'x' + getMultiplier();
  timeValue.classList.toggle('urgent', state.phase === 'playing' && state.timeLeft <= 5);
  const total = config().durationSec;
  timeBar.style.width = (total ? (state.timeLeft / total) * 100 : 0) + '%';
}

/** Shows the logged-in user's name and total score in the top bar. */
function renderPlayer(user) {
  document.getElementById('playerName').textContent = user.fullName || user.username;
  document.getElementById('playerTotal').textContent = user.totalScore || 0;
}

/**
 * Lists the user's last Speed Tap rounds in the side panel.
 * @param {Object} user
 */
function renderHistory(user) {
  historyList.innerHTML = '';
  const rounds = (user.activities || [])
    .filter(a => a.gameId === GAME_ID)
    .slice(-HISTORY_SIZE)
    .reverse();

  if (rounds.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'עדיין אין סבבים – בהצלחה!';
    historyList.appendChild(li);
    return;
  }
  rounds.forEach(a => {
    const li = document.createElement('li');
    const diff = document.createElement('span');
    diff.className = 'h-' + a.difficulty;
    diff.textContent = (DIFFICULTIES[a.difficulty] || {}).label || a.difficulty;
    const score = document.createElement('strong');
    score.textContent = a.score;
    const when = document.createElement('span');
    when.textContent = formatTime(a.timestamp);
    li.append(diff, score, when);
    historyList.appendChild(li);
  });
}

/**
 * Enables/disables controls according to the current phase.
 */
function renderControls() {
  const busy = state.phase === 'countdown' || state.phase === 'playing';
  startBtn.disabled = busy;
  stopBtn.disabled = !busy;
  difficultyGroup.disabled = busy;
  arena.dataset.state = state.phase;
}

/* =============================================================================
 * Targets
 * ========================================================================== */

/** Creates one target (normal/gold/bomb), positions it and starts its timers. */
function spawnTarget() {
  const cfg = config();
  if (state.targets.size >= cfg.maxTargets) return;

  // Pick a type
  const roll = Math.random();
  let type = 'normal';
  if (roll < cfg.bombChance) type = 'bomb';
  else if (roll < cfg.bombChance + cfg.goldChance) type = 'gold';

  const target = document.createElement('div');
  target.className = 'target' + (type === 'normal' ? '' : ' ' + type);
  target.dataset.type = type;
  target.textContent = type === 'bomb' ? '💣' : type === 'gold' ? '★' : '';
  target.style.width = cfg.size + 'px';
  target.style.height = cfg.size + 'px';
  target.style.setProperty('--life-ms', cfg.lifeMs + 'ms');

  const start = randomPosition(cfg.size);
  target.style.left = start.x + 'px';
  target.style.top = start.y + 'px';
  arena.appendChild(target);

  // Movement: every moveMs pick a new position; CSS transition animates the glide
  const move = () => {
    const pos = randomPosition(cfg.size);
    target.style.left = pos.x + 'px';
    target.style.top = pos.y + 'px';
  };
  setTimeout(move, 30); // first move right after insertion so it starts gliding
  const moveTimer = setInterval(move, cfg.moveMs);

  // Lifetime: the target disappears if not tapped in time
  const lifeTimer = setTimeout(() => expireTarget(target), cfg.lifeMs);

  state.targets.set(target, { moveTimer, lifeTimer });
}

/**
 * Stops a target's timers and removes it after its exit animation.
 * @param {HTMLElement} target
 * @param {'hit'|'expired'} exitClass
 */
function removeTarget(target, exitClass) {
  const timers = state.targets.get(target);
  if (!timers) return;
  clearInterval(timers.moveTimer);
  clearTimeout(timers.lifeTimer);
  state.targets.delete(target);

  // Freeze it where it is (stop the transition) and play the exit animation
  // (computed left/top = the current in-transition position)
  const computed = getComputedStyle(target);
  const currentLeft = computed.left;
  const currentTop = computed.top;
  target.style.transition = 'none';
  target.style.left = currentLeft;
  target.style.top = currentTop;
  target.classList.add(exitClass);
  setTimeout(() => target.remove(), 300);
}

/**
 * Called when a target's lifetime ends. Missing a normal/gold target
 * counts as a miss and breaks the streak; letting a bomb expire is fine.
 * @param {HTMLElement} target
 */
function expireTarget(target) {
  if (target.dataset.type !== 'bomb') {
    state.misses++;
    state.streak = 0;
  }
  removeTarget(target, 'expired');
  renderHud();
}

/**
 * Handles a tap on a target: updates score/streak according to its type.
 * @param {HTMLElement} target
 * @param {number} x - tap position inside the arena
 * @param {number} y
 */
function hitTarget(target, x, y) {
  const cfg = config();
  const type = target.dataset.type;

  if (type === 'bomb') {
    const penalty = cfg.points * 2;
    state.score = Math.max(0, state.score - penalty);
    state.streak = 0;
    showFloatingText(x, y, '-' + penalty, 'minus');
    flashClass(arena, 'flash-miss', 300);
    flashClass(scoreValue, 'drop');
  } else {
    const gained = cfg.points * (type === 'gold' ? 3 : 1) * getMultiplier();
    state.score += gained;
    state.hits++;
    state.streak++;
    showFloatingText(x, y, '+' + gained, type === 'gold' ? 'gold' : 'plus');
    flashClass(scoreValue, 'bump');
  }
  removeTarget(target, 'hit');
  renderHud();
}

/** Removes all targets immediately (end of round / logout). */
function clearAllTargets() {
  state.targets.forEach((timers, target) => {
    clearInterval(timers.moveTimer);
    clearTimeout(timers.lifeTimer);
    target.remove();
  });
  state.targets.clear();
  arena.querySelectorAll('.target, .float-text').forEach(el => el.remove());
}

/* =============================================================================
 * Round flow
 * ========================================================================== */

/** Resets state for a new round and starts the 3-2-1 countdown. */
function startRound() {
  if (state.phase === 'countdown' || state.phase === 'playing') return;

  state.difficulty = getSelectedDifficulty();
  const cfg = config();
  Object.assign(state, { score: 0, hits: 0, misses: 0, streak: 0, timeLeft: cfg.durationSec });

  clearAllTargets();
  summaryEl.classList.add('hidden');
  arena.style.setProperty('--move-ms', cfg.moveMs + 'ms');
  arena.classList.remove('diff-easy', 'diff-medium', 'diff-hard');
  arena.classList.add('diff-' + state.difficulty);

  state.phase = 'countdown';
  renderControls();
  renderHud();

  let count = 3;
  const showCount = () => {
    countdownEl.textContent = count;
    flashClass(countdownEl, 'tick', 900);
  };
  countdownEl.classList.remove('hidden');
  overlayText.textContent = 'מתכוננים...';
  showCount();

  state.countdownTimer = setInterval(() => {
    count--;
    if (count > 0) {
      showCount();
    } else {
      clearInterval(state.countdownTimer);
      state.countdownTimer = null;
      countdownEl.classList.add('hidden');
      beginPlaying();
    }
  }, 900);
}

/** Starts the game timer and the target spawner. */
function beginPlaying() {
  const cfg = config();
  state.phase = 'playing';
  state.startedAt = Date.now();
  renderControls();

  spawnTarget();
  state.spawnTimer = setInterval(spawnTarget, cfg.spawnMs);

  // Countdown timer: one tick per second
  state.tickTimer = setInterval(() => {
    state.timeLeft--;
    renderHud();
    if (state.timeLeft <= 0) endRound('timeup');
  }, 1000);
}

/**
 * Ends the round, saves the activity and shows the summary.
 * @param {'timeup'|'stopped'} reason
 */
function endRound(reason) {
  const wasCountdown = state.phase === 'countdown';
  clearInterval(state.tickTimer);
  clearInterval(state.spawnTimer);
  clearInterval(state.countdownTimer);
  state.tickTimer = state.spawnTimer = state.countdownTimer = null;
  clearAllTargets();
  countdownEl.classList.add('hidden');

  // Stopped before the game actually began -> nothing to save
  if (wasCountdown) {
    state.phase = 'idle';
    state.timeLeft = 0;
    overlayText.textContent = 'הסבב בוטל. בחרו רמת קושי ולחצו "התחלה"';
    renderControls();
    renderHud();
    return;
  }

  state.phase = 'ended';
  renderControls();
  renderHud();

  const cfg = config();
  const durationSec = reason === 'timeup'
    ? cfg.durationSec
    : Math.min(cfg.durationSec, Math.round((Date.now() - state.startedAt) / 1000));

  // Best score at this difficulty BEFORE saving this round
  const before = getCurrentUser();
  const prevBest = before
    ? Math.max(-1, ...(before.activities || [])
        .filter(a => a.gameId === GAME_ID && a.difficulty === state.difficulty)
        .map(a => a.score))
    : -1;

  // Save through the shared storage layer
  const updatedUser = recordGameActivity({
    gameId: GAME_ID,
    gameName: GAME_NAME,
    difficulty: state.difficulty,
    score: state.score,
    durationSec
  });

  renderSummary(reason, durationSec, prevBest, updatedUser);
  overlayText.textContent = reason === 'timeup' ? '⏰ הזמן נגמר!' : 'הסבב נעצר';
}

/**
 * Fills the summary panel after a round.
 * @param {'timeup'|'stopped'} reason
 * @param {number} durationSec
 * @param {number} prevBest - previous best at this difficulty (-1 = none)
 * @param {Object|null} updatedUser - result of recordGameActivity
 */
function renderSummary(reason, durationSec, prevBest, updatedUser) {
  const attempts = state.hits + state.misses;
  const accuracy = attempts ? Math.round((state.hits / attempts) * 100) : 0;

  document.getElementById('summaryTitle').textContent =
    reason === 'timeup' ? '⏰ הזמן נגמר – סיום סבב!' : '■ הסבב נעצר';
  document.getElementById('sumScore').textContent = state.score;
  document.getElementById('sumDifficulty').textContent = config().label;
  document.getElementById('sumHits').textContent = state.hits;
  document.getElementById('sumMisses').textContent = state.misses;
  document.getElementById('sumAccuracy').textContent = accuracy + '%';
  document.getElementById('sumDuration').textContent = durationSec + ' שנ׳';

  const bestEl = document.getElementById('sumBest');
  if (prevBest < 0) bestEl.textContent = '🎉 הסבב הראשון שלך ברמה הזו!';
  else if (state.score > prevBest) bestEl.textContent = `🏆 שיא חדש! (השיא הקודם: ${prevBest})`;
  else bestEl.textContent = `השיא שלך ברמה הזו: ${prevBest}`;

  const savedEl = document.getElementById('sumSaved');
  if (updatedUser) {
    savedEl.textContent = `✔ התוצאה נשמרה. ניקוד מצטבר: ${updatedUser.totalScore}`;
    savedEl.classList.remove('error');
    renderPlayer(updatedUser);
    renderHistory(updatedUser);
  } else {
    savedEl.textContent = '✖ לא ניתן לשמור – פג תוקף ההתחברות. יש להתחבר מחדש.';
    savedEl.classList.add('error');
  }

  summaryEl.classList.remove('hidden');
}

/* =============================================================================
 * Events
 * ========================================================================== */

/**
 * Pointer handler for the arena: tap on a target = hit,
 * tap on empty space = miss (with a penalty on medium/hard).
 * @param {PointerEvent} event
 */
function handleArenaPointer(event) {
  if (state.phase !== 'playing') return;
  const rect = arena.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;

  const target = event.target.closest('.target');
  if (target && state.targets.has(target)) {
    hitTarget(target, x, y);
    return;
  }

  // Empty-space click
  const penalty = config().missPenalty;
  state.misses++;
  state.streak = 0;
  if (penalty) {
    state.score = Math.max(0, state.score - penalty);
    showFloatingText(x, y, '-' + penalty, 'minus');
    flashClass(scoreValue, 'drop');
  }
  renderHud();
}

/** Logs out: stops any running round (without saving) and goes to auth page. */
function handleLogout() {
  clearInterval(state.tickTimer);
  clearInterval(state.spawnTimer);
  clearInterval(state.countdownTimer);
  clearAllTargets();
  clearSessionCookie();
  window.location.href = AUTH_URL;
}

/** Page entry point: auth guard, initial render and event wiring. */
function initSpeedGame() {
  const user = getCurrentUser();
  if (!user) {
    // No valid session -> back to login
    window.location.replace(AUTH_URL);
    return;
  }

  renderPlayer(user);
  renderHistory(user);
  state.difficulty = getSelectedDifficulty();
  state.timeLeft = config().durationSec;
  renderHud();
  renderControls();

  document.querySelectorAll('input[name="difficulty"]').forEach(radio => {
    radio.addEventListener('change', () => {
      if (state.phase === 'playing' || state.phase === 'countdown') return;
      state.difficulty = getSelectedDifficulty();
      state.timeLeft = config().durationSec;
      renderHud();
    });
  });

  startBtn.addEventListener('click', startRound);
  stopBtn.addEventListener('click', () => endRound('stopped'));
  playAgainBtn.addEventListener('click', () => {
    startRound();
    arena.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  logoutBtn.addEventListener('click', handleLogout);
  arena.addEventListener('pointerdown', handleArenaPointer);
}

initSpeedGame();
