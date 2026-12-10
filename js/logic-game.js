/**
 * MindArcade - logic-game.js
 * -----------------------------------------------------------------------------
 * Game 2: "Logic Code" (gameId 'logic-code').
 * The computer picks a secret 4-digit code; the player guesses it within a
 * limited number of attempts (by difficulty). Each guess gets feedback:
 * "exact" = right digit in the right place, "misplaced" = digit exists elsewhere.
 * The result of every finished round (win or loss) is saved with
 * recordGameActivity() from ../js/storage.js, which must be loaded first.
 */

const GAME_ID = 'logic-code';
const GAME_NAME = 'פיצוח קוד לוגי';
const AUTH_URL = './auth.html';
const CODE_LENGTH = 4;
/** How many past rounds to list in "my recent rounds". */
const HISTORY_SIZE = 5;

/**
 * Difficulty settings.
 * attempts   - number of guesses allowed
 * multiplier - points per remaining attempt on a win
 * label      - Hebrew name for display
 */
const DIFFICULTIES = {
  easy:   { label: 'קל',     attempts: 10, multiplier: 15 },
  medium: { label: 'בינוני', attempts: 8,  multiplier: 20 },
  hard:   { label: 'קשה',    attempts: 6,  multiplier: 30 }
};

/** Current round state. */
const state = {
  secretCode: [],
  difficulty: 'medium',
  attemptsUsed: 0,
  isGameOver: false,
  startTime: Date.now(),
  timer: null
};

/* ---------- DOM references ---------- */
const guessForm = document.getElementById('guessForm');
const guessInput = document.getElementById('guessInput');
const guessBtn = document.getElementById('guessBtn');
const guessesList = document.getElementById('guessesList');
const attemptsLeftEl = document.getElementById('attemptsLeft');
const attemptsUsedEl = document.getElementById('attemptsUsed');
const elapsedEl = document.getElementById('elapsedTime');
const potentialEl = document.getElementById('potentialScore');
const statusMessageEl = document.getElementById('statusMessage');
const restartBtn = document.getElementById('restartBtn');
const boardEl = document.getElementById('board');
const historyList = document.getElementById('historyList');

/* =============================================================================
 * Game logic
 * ========================================================================== */

/** @returns {Object} settings of the current difficulty. */
function config() {
  return DIFFICULTIES[state.difficulty];
}

/** @returns {string} the difficulty chosen in the radio group. */
function getSelectedDifficulty() {
  const checked = document.querySelector('input[name="difficulty"]:checked');
  return checked && DIFFICULTIES[checked.value] ? checked.value : 'medium';
}

/** @returns {string[]} a random code of CODE_LENGTH digits (repeats allowed). */
function generateSecretCode() {
  const code = [];
  for (let i = 0; i < CODE_LENGTH; i++) {
    code.push(String(Math.floor(Math.random() * 10)));
  }
  return code;
}

/**
 * Compares a guess with the secret code.
 * Handles repeated digits correctly: each secret digit is matched at most once.
 * @param {string[]} guessArr
 * @param {string[]} targetArr
 * @returns {{exactMatches:number, misplacedMatches:number, tiles:string[]}}
 *          tiles[i] is 'exact' | 'misplaced' | 'none' for each guessed digit.
 */
function evaluateGuess(guessArr, targetArr) {
  const tiles = new Array(CODE_LENGTH).fill('none');
  const pool = [];

  // Pass 1: exact matches
  for (let i = 0; i < CODE_LENGTH; i++) {
    if (guessArr[i] === targetArr[i]) tiles[i] = 'exact';
    else pool.push(targetArr[i]);
  }
  // Pass 2: misplaced digits, taken from the remaining (unmatched) secret digits
  for (let i = 0; i < CODE_LENGTH; i++) {
    if (tiles[i] === 'exact') continue;
    const idx = pool.indexOf(guessArr[i]);
    if (idx !== -1) {
      tiles[i] = 'misplaced';
      pool.splice(idx, 1);
    }
  }

  return {
    exactMatches: tiles.filter(t => t === 'exact').length,
    misplacedMatches: tiles.filter(t => t === 'misplaced').length,
    tiles
  };
}

/**
 * Points for a round: (remaining attempts + 1) * difficulty multiplier on a win, 0 on a loss.
 * @param {boolean} won
 */
function calculateScore(won) {
  if (!won) return 0;
  const remaining = Math.max(0, config().attempts - state.attemptsUsed);
  return (remaining + 1) * config().multiplier;
}

/** @returns {number} seconds since the round started. */
function elapsedSeconds() {
  return Math.max(1, Math.round((Date.now() - state.startTime) / 1000));
}

/**
 * Saves the finished round for the logged-in user via the shared storage layer
 * and refreshes the top bar + recent rounds list.
 * @param {number} points
 * @returns {Object|null} updated user (null if the session expired)
 */
function saveGameResult(points) {
  const updatedUser = recordGameActivity({
    gameId: GAME_ID,
    gameName: GAME_NAME,
    difficulty: state.difficulty,
    score: points,
    durationSec: elapsedSeconds()
  });
  if (updatedUser) {
    renderPlayer(updatedUser);
    renderHistory(updatedUser);
  }
  return updatedUser;
}

/* =============================================================================
 * Rendering
 * ========================================================================== */

/**
 * Shows a status message.
 * @param {string} text
 * @param {''|'is-win'|'is-lose'|'is-error'} [kind]
 */
function setStatus(text, kind = '') {
  statusMessageEl.textContent = text;
  statusMessageEl.className = 'status-msg' + (kind ? ' ' + kind : '');
}

/** Updates the HUD (attempts, guesses, potential score). */
function renderHud() {
  const left = Math.max(0, config().attempts - state.attemptsUsed);
  attemptsLeftEl.textContent = left;
  attemptsLeftEl.classList.toggle('urgent', !state.isGameOver && left <= 2);
  attemptsUsedEl.textContent = state.attemptsUsed;
  // Score you would get by solving it with the next guess
  potentialEl.textContent = state.isGameOver ? '-' : left * config().multiplier;
}

/** Shows the logged-in user's name and total score in the top bar. */
function renderPlayer(user) {
  document.getElementById('playerName').textContent = user.fullName || user.username;
  document.getElementById('playerTotal').textContent = user.totalScore || 0;
}

/** Formats an ISO timestamp as a short local date/time. */
function formatTime(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' }) + ' ' +
         d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
}

/** Lists the user's last Logic Code rounds in the side panel. */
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
    score.textContent = a.score > 0 ? a.score : '✖ 0';
    const when = document.createElement('span');
    when.textContent = formatTime(a.timestamp);
    li.append(diff, score, when);
    historyList.appendChild(li);
  });
}

/**
 * Adds a guess row (digit tiles + exact/misplaced badges) at the top of the list.
 * @param {string} guessStr
 * @param {{exactMatches:number, misplacedMatches:number, tiles:string[]}} result
 */
function renderGuessRow(guessStr, result) {
  const item = document.createElement('li');
  item.className = 'guess-row';

  const number = document.createElement('span');
  number.className = 'guess-number';
  number.textContent = '#' + state.attemptsUsed;

  const digitsWrap = document.createElement('div');
  digitsWrap.className = 'guess-digits';
  [...guessStr].forEach((ch, index) => {
    const tile = document.createElement('span');
    tile.className = 'digit-tile';
    if (result.tiles[index] === 'exact') tile.classList.add('is-exact');
    else if (result.tiles[index] === 'misplaced') tile.classList.add('is-misplaced');
    tile.textContent = ch;
    digitsWrap.appendChild(tile);
  });

  const feedback = document.createElement('div');
  feedback.className = 'guess-feedback';
  const exactBadge = document.createElement('span');
  exactBadge.className = 'badge exact';
  exactBadge.textContent = 'בול: ' + result.exactMatches;
  const misplacedBadge = document.createElement('span');
  misplacedBadge.className = 'badge misplaced';
  misplacedBadge.textContent = 'פגיעה: ' + result.misplacedMatches;
  feedback.append(exactBadge, misplacedBadge);

  item.append(number, digitsWrap, feedback);
  guessesList.prepend(item);
}

/* =============================================================================
 * Round flow
 * ========================================================================== */

/** Stops the elapsed-time timer and locks the input. */
function finishRound(boardState) {
  state.isGameOver = true;
  clearInterval(state.timer);
  state.timer = null;
  guessInput.disabled = true;
  guessBtn.disabled = true;
  boardEl.dataset.state = boardState;
  renderHud();
}

/** Starts a new round with the selected difficulty. */
function startNewGame() {
  state.difficulty = getSelectedDifficulty();
  state.secretCode = generateSecretCode();
  state.attemptsUsed = 0;
  state.isGameOver = false;
  state.startTime = Date.now();

  clearInterval(state.timer);
  elapsedEl.textContent = '0';
  state.timer = setInterval(() => {
    elapsedEl.textContent = Math.round((Date.now() - state.startTime) / 1000);
  }, 1000);

  guessesList.innerHTML = '';
  boardEl.dataset.state = 'playing';
  guessInput.value = '';
  guessInput.disabled = false;
  guessBtn.disabled = false;
  guessInput.classList.remove('invalid');
  guessInput.focus();

  setStatus(`רמה: ${config().label}. הזינו ניחוש בן ${CODE_LENGTH} ספרות כדי להתחיל.`);
  renderHud();
}

/**
 * Handles a submitted guess: validates it, shows feedback, and ends the
 * round on a win or when attempts run out (saving the result).
 * @param {SubmitEvent} event
 */
function handleGuess(event) {
  event.preventDefault();
  if (state.isGameOver) return;

  const value = guessInput.value.trim();
  const validPattern = new RegExp(`^\\d{${CODE_LENGTH}}$`);
  if (!validPattern.test(value)) {
    guessInput.classList.remove('invalid');
    void guessInput.offsetWidth; // restart the shake animation
    guessInput.classList.add('invalid');
    setStatus(`יש להזין בדיוק ${CODE_LENGTH} ספרות (0-9).`, 'is-error');
    return;
  }
  guessInput.classList.remove('invalid');

  state.attemptsUsed++;
  const result = evaluateGuess([...value], state.secretCode);
  renderGuessRow(value, result);
  guessInput.value = '';

  // Win
  if (result.exactMatches === CODE_LENGTH) {
    const earned = calculateScore(true);
    finishRound('won');
    const saved = saveGameResult(earned);
    setStatus(
      `🎉 כל הכבוד! פיצחת את הקוד ב-${state.attemptsUsed} ניסיונות וצברת ${earned} נקודות.` +
      (saved ? '' : ' (לא נשמר – פג תוקף ההתחברות)'),
      'is-win'
    );
    return;
  }

  // Out of attempts
  if (state.attemptsUsed >= config().attempts) {
    finishRound('lost');
    saveGameResult(0);
    setStatus(`נגמרו הניסיונות. הקוד הסודי היה: ${state.secretCode.join('')}`, 'is-lose');
    return;
  }

  setStatus(`בול: ${result.exactMatches}, פגיעה: ${result.misplacedMatches}. נסו שוב!`);
  renderHud();
  guessInput.focus();
}

/** Logs out and goes back to the login/registration page. */
function handleLogout() {
  clearInterval(state.timer);
  clearSessionCookie();
  window.location.href = AUTH_URL;
}

/** Page entry point: auth guard, initial render and event wiring. */
function initLogicGame() {
  const user = getCurrentUser();
  if (!user) {
    window.location.replace(AUTH_URL);
    return;
  }
  renderPlayer(user);
  renderHistory(user);

  // Digits only while typing
  guessInput.addEventListener('input', () => {
    guessInput.value = guessInput.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
  });
  guessForm.addEventListener('submit', handleGuess);
  restartBtn.addEventListener('click', startNewGame);
  document.querySelectorAll('input[name="difficulty"]').forEach(radio => {
    radio.addEventListener('change', startNewGame);
  });
  document.getElementById('logoutBtn').addEventListener('click', handleLogout);

  startNewGame();
}

initLogicGame();
