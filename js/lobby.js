/**
 * MindArcade - lobby.js
 * -----------------------------------------------------------------------------
 * Lobby page logic: shows the logged-in user's stats and game history,
 * the game cards (active + "in development") and a leaderboard of other users.
 * All data comes from ../js/storage.js (getCurrentUser, getUsers, ...),
 * which must be loaded first. Without a valid session -> back to auth.html.
 */

const AUTH_URL = './auth.html';

/** Hebrew labels for the shared difficulty values. */
const DIFFICULTY_LABELS = { easy: 'קל', medium: 'בינוני', hard: 'קשה' };

/**
 * Game cards shown in the lobby.
 * gameId must match the gameId each game sends to recordGameActivity.
 */
const GAMES_LIST = [
  {
    gameId: 'speed-tap',
    icon: '⚡',
    title: 'Speed Tap',
    description: 'עיגולים נעים מול השעון – תנועה, אנימציה ו-3 רמות קושי.',
    url: './game-speed.html',
    available: true
  },
  {
    gameId: 'logic-code',
    icon: '🧩',
    title: 'פיצוח קוד לוגי',
    description: 'ניחוש קוד סודי של 4 ספרות עם משוב "בול" ו"פגיעה".',
    url: './game-logic.html',
    available: true
  },
  {
    gameId: 'trivia-quiz',
    icon: '❓',
    title: 'חידון טריוויה מהיר',
    description: 'שאלות ידע ומהירות מחשבה.',
    url: '#',
    available: false
  },
  {
    gameId: 'sliding-puzzle',
    icon: '🧱',
    title: 'פאזל הזזה',
    description: 'סידור אריחים בסדר עולה.',
    url: '#',
    available: false
  }
];

/* =============================================================================
 * Helpers
 * ========================================================================== */

/** Formats an ISO date string for display ("-" when missing/invalid). */
function formatDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('he-IL', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

/** @returns {Array} the user's activities array (never undefined). */
function activitiesOf(user) {
  return Array.isArray(user.activities) ? user.activities : [];
}

/**
 * Creates a table row from cell values (text only - safe from HTML injection).
 * @param {Array<string|number|{text:string, className:string}>} cells
 * @returns {HTMLTableRowElement}
 */
function createRow(cells) {
  const tr = document.createElement('tr');
  cells.forEach(cell => {
    const td = document.createElement('td');
    if (cell !== null && typeof cell === 'object') {
      td.textContent = cell.text;
      td.className = cell.className;
    } else {
      td.textContent = cell;
    }
    tr.appendChild(td);
  });
  return tr;
}

/**
 * Creates a single full-width "empty" row for a table.
 * @param {string} text
 * @param {number} colspan
 */
function createEmptyRow(text, colspan) {
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = colspan;
  td.className = 'empty';
  td.textContent = text;
  tr.appendChild(td);
  return tr;
}

/* =============================================================================
 * Rendering
 * ========================================================================== */

/** Fills the top bar and the "my stats" panel. */
function renderCurrentUser(user) {
  const name = user.fullName || user.username;
  document.getElementById('playerName').textContent = name;
  document.getElementById('playerTotal').textContent = user.totalScore || 0;
  document.getElementById('welcomeName').textContent = name;
  document.getElementById('statUsername').textContent = user.username;
  document.getElementById('statLogins').textContent = user.loginCount || 0;
  document.getElementById('statLastLogin').textContent = formatDate(user.lastLoginAt);
  document.getElementById('statGames').textContent = activitiesOf(user).length;
  document.getElementById('statTotal').textContent = user.totalScore || 0;
}

/** Fills the game history table (newest first). */
function renderHistory(user) {
  const tbody = document.getElementById('historyBody');
  tbody.innerHTML = '';
  const activities = activitiesOf(user).slice().reverse();

  if (!activities.length) {
    tbody.appendChild(createEmptyRow('עדיין לא נרשמו משחקים – בחרו משחק למטה!', 5));
    return;
  }
  activities.forEach(a => {
    tbody.appendChild(createRow([
      a.gameName || a.gameId || '-',
      { text: DIFFICULTY_LABELS[a.difficulty] || a.difficulty || '-', className: 'diff-label-' + a.difficulty },
      a.score ?? 0,
      (a.durationSec ?? 0) + ' שנ׳',
      formatDate(a.timestamp)
    ]));
  });
}

/** Fills the leaderboard of all other users, sorted by total score. */
function renderOtherUsers(currentUser) {
  const tbody = document.getElementById('otherUsersBody');
  tbody.innerHTML = '';
  const others = getUsers()
    .filter(u => u.username !== currentUser.username)
    .sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0));

  if (!others.length) {
    tbody.appendChild(createEmptyRow('אין משתמשים נוספים במערכת.', 4));
    return;
  }
  others.forEach((u, idx) => {
    const row = createRow([idx + 1, u.fullName || u.username, u.totalScore || 0, activitiesOf(u).length]);
    if (idx === 0) row.classList.add('rank-1');
    tbody.appendChild(row);
  });
}

/** Builds the game cards; active games show the user's best score. */
function renderGames(user) {
  const grid = document.getElementById('gamesGrid');
  grid.innerHTML = '';

  GAMES_LIST.forEach(game => {
    const card = document.createElement('article');
    card.className = game.available ? 'game-card is-active' : 'game-card is-locked';

    const icon = document.createElement('div');
    icon.className = 'game-icon';
    icon.textContent = game.icon;

    const title = document.createElement('h3');
    title.textContent = game.title;

    const desc = document.createElement('p');
    desc.textContent = game.description;

    card.append(icon, title, desc);

    if (game.available) {
      const scores = activitiesOf(user).filter(a => a.gameId === game.gameId).map(a => a.score || 0);
      const best = document.createElement('p');
      best.className = 'game-best';
      best.textContent = scores.length ? `🏆 השיא שלך: ${Math.max(...scores)}` : 'עוד לא שיחקת';
      card.appendChild(best);
    }

    const action = document.createElement(game.available ? 'a' : 'button');
    action.className = game.available ? 'btn btn-primary' : 'btn btn-ghost';
    if (game.available) {
      action.href = game.url;
      action.textContent = '▶ התחל משחק';
    } else {
      action.type = 'button';
      action.disabled = true;
      action.textContent = 'עדיין בפיתוח';
    }
    card.appendChild(action);
    grid.appendChild(card);
  });
}

/* =============================================================================
 * Init
 * ========================================================================== */

/** Page entry point: auth guard, render everything, wire logout. */
function initLobby() {
  const user = getCurrentUser();
  if (!user) {
    window.location.replace(AUTH_URL);
    return;
  }

  renderCurrentUser(user);
  renderHistory(user);
  renderGames(user);
  renderOtherUsers(user);

  document.getElementById('logoutBtn').addEventListener('click', () => {
    clearSessionCookie();
    window.location.href = AUTH_URL;
  });
}

initLobby();
