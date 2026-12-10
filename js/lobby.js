// Lobby rendering for current user, leaderboard, and game cards
const USERS_KEY = "arcade_users";
const SESSION_COOKIE = "arcade_active_user";

const GAMES_LIST = [
  {
    id: "speed-game",
    title: "ציד אריחים ממוספרים",
    description: "תנועה, אנימציה ורמות קושי מול השעון.",
    url: "game-speed.html",
    available: true
  },
  {
    id: "logic-game",
    title: "פיצוח קוד לוגי",
    description: "ניחוש קוד סודי של 4 ספרות עם משוב מיקום.",
    url: "game-logic.html",
    available: true
  },
  {
    id: "trivia-quiz",
    title: "חידון טריוויה מהיר",
    description: "שאלות ידע ומהירות מחשבה.",
    url: "#",
    available: false
  },
  {
    id: "sliding-puzzle",
    title: "פאזל הזזה",
    description: "סידור אריחים בסדר עולה.",
    url: "#",
    available: false
  }
];

function getCookie(name) {
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${encodeURIComponent(name)}=`));
  return match ? decodeURIComponent(match.split("=")[1]) : "";
}

function clearCookie(name) {
  document.cookie = `${encodeURIComponent(name)}=; max-age=0; path=/`;
}

function getUsers() {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function getCurrentUser(users) {
  const activeId = getCookie(SESSION_COOKIE) || localStorage.getItem("arcade_current_user") || "";
  if (!activeId) return null;
  return users.find((u) => u.username === activeId || u.email === activeId) || null;
}

function formatDate(isoOrText) {
  if (!isoOrText) return "אין נתון";
  const d = new Date(isoOrText);
  return Number.isNaN(d.getTime()) ? isoOrText : d.toLocaleString("he-IL");
}

function renderCurrentUser(user) {
  const box = document.getElementById("currentUserPanel");
  if (!box) return;

  if (!user) {
    box.innerHTML = "<p>לא זוהה משתמש מחובר.</p>";
    return;
  }

  const history = Array.isArray(user.history) ? user.history : [];
  const historyRows = history.length
    ? history
        .slice()
        .reverse()
        .map(
          (item) => `
            <tr>
              <td>${item.gameName || "-"}</td>
              <td>${item.difficulty || "-"}</td>
              <td>${item.score ?? 0}</td>
              <td>${formatDate(item.date)}</td>
            </tr>
          `
        )
        .join("")
    : `<tr><td colspan="4">עדיין לא נרשמו משחקים.</td></tr>`;

  box.innerHTML = `
    <h2>המשתמש שלי: ${user.fullName || user.username}</h2>
    <div class="user-stats">
      <span>שם משתמש: <strong>${user.username}</strong></span>
      <span>מספר כניסות: <strong>${user.loginCount ?? 0}</strong></span>
      <span>כניסה אחרונה: <strong>${formatDate(user.lastLoginAt)}</strong></span>
      <span>סך ניקוד: <strong>${user.totalScore ?? 0}</strong></span>
    </div>
    <h3>היסטוריית משחקים</h3>
    <table class="data-table">
      <thead>
        <tr>
          <th>משחק</th>
          <th>רמה</th>
          <th>ניקוד</th>
          <th>תאריך ושעה</th>
        </tr>
      </thead>
      <tbody>${historyRows}</tbody>
    </table>
  `;
}

function renderOtherUsers(users, currentUser) {
  const tbody = document.getElementById("otherUsersBody");
  if (!tbody) return;

  const others = users
    .filter((u) => !currentUser || u.username !== currentUser.username)
    .sort((a, b) => (b.totalScore ?? 0) - (a.totalScore ?? 0));

  if (!others.length) {
    tbody.innerHTML = `<tr><td colspan="4">אין משתמשים נוספים במערכת.</td></tr>`;
    return;
  }

  tbody.innerHTML = others
    .map(
      (u, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${u.fullName || u.username}</td>
          <td>${u.totalScore ?? 0}</td>
          <td>${Array.isArray(u.history) ? u.history.length : 0}</td>
        </tr>
      `
    )
    .join("");
}

function renderGames() {
  const grid = document.getElementById("gamesGrid");
  if (!grid) return;

  grid.innerHTML = "";

  GAMES_LIST.forEach((game) => {
    const card = document.createElement("article");
    card.className = game.available ? "game-card is-active" : "game-card is-locked";

    const title = document.createElement("h3");
    title.textContent = game.title;

    const desc = document.createElement("p");
    desc.textContent = game.description;

    const action = document.createElement(game.available ? "a" : "button");
    action.className = "game-btn";

    if (game.available) {
      action.href = game.url;
      action.textContent = "התחל משחק";
    } else {
      action.type = "button";
      action.disabled = true;
      action.textContent = "עדיין בפיתוח";
    }

    card.append(title, desc, action);
    grid.appendChild(card);
  });
}

function initLogout() {
  const logoutBtn = document.getElementById("logoutBtn");
  if (!logoutBtn) return;

  logoutBtn.addEventListener("click", () => {
    clearCookie(SESSION_COOKIE);
    localStorage.removeItem("arcade_current_user");
    window.location.href = "login.html";
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const users = getUsers();
  const currentUser = getCurrentUser(users);
  renderCurrentUser(currentUser);
  renderOtherUsers(users, currentUser);
  renderGames();
  initLogout();
});
