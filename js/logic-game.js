// Logic Code game: guess a 4-digit secret code within limited attempts
const USERS_KEY = "arcade_users";
const SESSION_COOKIE = "arcade_active_user";
const CODE_LENGTH = 4;

const DIFFICULTY_ATTEMPTS = {
  easy: 10,
  medium: 8,
  hard: 6
};

let secretCode = [];
let maxAttempts = DIFFICULTY_ATTEMPTS.medium;
let attemptsUsed = 0;
let isGameOver = false;
let startTime = Date.now();
let scoreSaved = false;

const difficultySelect = document.getElementById("difficultySelect");
const guessForm = document.getElementById("guessForm");
const guessInput = document.getElementById("guessInput");
const guessesList = document.getElementById("guessesList");
const attemptsLeftEl = document.getElementById("attemptsLeft");
const statusMessageEl = document.getElementById("statusMessage");
const restartBtn = document.getElementById("restartBtn");

function generateSecretCode() {
  const code = [];
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code.push(String(Math.floor(Math.random() * 10)));
  }
  return code;
}

function evaluateGuess(guessArr, targetArr) {
  let exactMatches = 0;
  const targetRemaining = [];
  const guessRemaining = [];

  for (let i = 0; i < CODE_LENGTH; i += 1) {
    if (guessArr[i] === targetArr[i]) {
      exactMatches += 1;
    } else {
      targetRemaining.push(targetArr[i]);
      guessRemaining.push(guessArr[i]);
    }
  }

  let misplacedMatches = 0;
  const pool = [...targetRemaining];

  for (const digit of guessRemaining) {
    const idx = pool.indexOf(digit);
    if (idx !== -1) {
      misplacedMatches += 1;
      pool.splice(idx, 1);
    }
  }

  return { exactMatches, misplacedMatches };
}

function calculateScore(won) {
  if (!won) return 0;
  const multiplier = difficultySelect?.value === "hard" ? 30 : difficultySelect?.value === "medium" ? 20 : 15;
  const remaining = Math.max(0, maxAttempts - attemptsUsed);
  return (remaining + 1) * multiplier;
}

function getActiveUsername() {
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${encodeURIComponent(SESSION_COOKIE)}=`));
  if (match) return decodeURIComponent(match.split("=")[1]);
  return localStorage.getItem("arcade_current_user") || "";
}

function saveGameResult(points) {
  if (scoreSaved) return;
  scoreSaved = true;

  const activeUser = getActiveUsername();
  if (!activeUser) return;

  try {
    const users = JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
    const idx = users.findIndex((u) => u.username === activeUser || u.email === activeUser);
    if (idx === -1) return;

    const elapsedSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
    users[idx].totalScore = (users[idx].totalScore ?? 0) + points;
    users[idx].history = Array.isArray(users[idx].history) ? users[idx].history : [];
    users[idx].history.push({
      gameName: "פיצוח קוד לוגי",
      difficulty: difficultySelect?.value || "medium",
      score: points,
      durationSec: elapsedSec,
      date: new Date().toISOString()
    });

    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage errors
  }
}

function updateAttemptsDisplay() {
  if (attemptsLeftEl) {
    attemptsLeftEl.textContent = String(Math.max(0, maxAttempts - attemptsUsed));
  }
}

function renderGuessRow(guessStr, exactMatches, misplacedMatches) {
  if (!guessesList) return;

  const item = document.createElement("li");
  item.className = "guess-row";

  const digitsWrap = document.createElement("div");
  digitsWrap.className = "guess-digits";

  [...guessStr].forEach((ch, index) => {
    const tile = document.createElement("span");
    tile.className = "digit-tile";
    if (ch === secretCode[index]) {
      tile.classList.add("is-exact");
    } else if (secretCode.includes(ch)) {
      tile.classList.add("is-misplaced");
    }
    tile.textContent = ch;
    digitsWrap.appendChild(tile);
  });

  const feedback = document.createElement("div");
  feedback.className = "guess-feedback";
  feedback.innerHTML = `
    <span class="badge exact">בול: ${exactMatches}</span>
    <span class="badge misplaced">פגיעה: ${misplacedMatches}</span>
  `;

  item.append(digitsWrap, feedback);
  guessesList.prepend(item);
}

function startNewGame() {
  const diff = difficultySelect?.value || "medium";
  maxAttempts = DIFFICULTY_ATTEMPTS[diff] || DIFFICULTY_ATTEMPTS.medium;
  secretCode = generateSecretCode();
  attemptsUsed = 0;
  isGameOver = false;
  scoreSaved = false;
  startTime = Date.now();

  if (guessesList) guessesList.innerHTML = "";
  if (guessInput) {
    guessInput.value = "";
    guessInput.disabled = false;
    guessInput.focus();
  }
  const submitBtn = guessForm?.querySelector("button[type='submit']");
  if (submitBtn) submitBtn.disabled = false;

  if (statusMessageEl) {
    statusMessageEl.textContent = "הזן ניחוש בן 4 ספרות כדי להתחיל.";
    statusMessageEl.className = "status-msg";
  }

  updateAttemptsDisplay();
}

guessForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  if (isGameOver || !guessInput) return;

  const value = guessInput.value.trim();
  const validPattern = new RegExp(`^\\d{${CODE_LENGTH}}$`);

  if (!validPattern.test(value)) {
    if (statusMessageEl) {
      statusMessageEl.textContent = "יש להזין בדיוק 4 ספרות (0-9).";
      statusMessageEl.className = "status-msg is-error";
    }
    return;
  }

  attemptsUsed += 1;
  const { exactMatches, misplacedMatches } = evaluateGuess([...value], secretCode);
  renderGuessRow(value, exactMatches, misplacedMatches);
  updateAttemptsDisplay();
  guessInput.value = "";

  if (exactMatches === CODE_LENGTH) {
    isGameOver = true;
    const earned = calculateScore(true);
    saveGameResult(earned);
    if (statusMessageEl) {
      statusMessageEl.textContent = `כל הכבוד! פיצחת את הקוד וצברת ${earned} נקודות.`;
      statusMessageEl.className = "status-msg is-win";
    }
    guessInput.disabled = true;
    const submitBtn = guessForm.querySelector("button[type='submit']");
    if (submitBtn) submitBtn.disabled = true;
    return;
  }

  if (attemptsUsed >= maxAttempts) {
    isGameOver = true;
    saveGameResult(0);
    if (statusMessageEl) {
      statusMessageEl.textContent = `נגמרו הניסיונות. הקוד הסודי היה: ${secretCode.join("")}`;
      statusMessageEl.className = "status-msg is-lose";
    }
    guessInput.disabled = true;
    const submitBtn = guessForm.querySelector("button[type='submit']");
    if (submitBtn) submitBtn.disabled = true;
    return;
  }

  if (statusMessageEl) {
    statusMessageEl.textContent = `התאמות מדויקות: ${exactMatches}, ספרות במיקום אחר: ${misplacedMatches}.`;
    statusMessageEl.className = "status-msg";
  }
});

difficultySelect?.addEventListener("change", startNewGame);
restartBtn?.addEventListener("click", startNewGame);

document.addEventListener("DOMContentLoaded", startNewGame);
