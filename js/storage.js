/**
 * MindArcade - storage.js
 * -----------------------------------------------------------------------------
 * Shared data-access layer (contract between partner 1 and partner 2).
 * All persistent data lives in the browser:
 *   - localStorage key 'mindarcade_users_v1' -> JSON array of user objects
 *   - cookie 'mindarcade_session'             -> username of the logged-in user
 *
 * Plain script (no ES modules): every function below is a global (window.*),
 * so any page can load it with <script src="../js/storage.js"></script>
 * BEFORE its own page script.
 *
 * NOTE: browsers such as Chrome do not store cookies for pages opened via
 * file://. Run the site through a local server (e.g. VS Code "Live Server").
 */

/** localStorage key that holds the users array. */
const USERS_STORAGE_KEY = 'mindarcade_users_v1';

/** Name of the session cookie (value = active username). */
const SESSION_COOKIE_NAME = 'mindarcade_session';

/** Default session lifetime in seconds (1 hour). */
const DEFAULT_SESSION_SECONDS = 3600;

/**
 * User object shape (documentation only):
 * {
 *   username: string,            // unique
 *   fullName: string,
 *   email: string,
 *   password: string,
 *   failedLoginAttempts: number, // default 0
 *   isLocked: boolean,           // default false
 *   loginCount: number,          // default 0
 *   lastLoginAt: string | null,  // ISO date string
 *   totalScore: number,          // default 0
 *   activities: Array<{ gameId, gameName, difficulty, score, durationSec, timestamp }>
 * }
 * (auth.js also stores the optional extra profile fields: age, interest.)
 */

/**
 * Reads all users from localStorage.
 * @returns {Array<Object>} the users array, or [] if missing/corrupted.
 */
function getUsers() {
  const raw = localStorage.getItem(USERS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('MindArcade: corrupted users data in localStorage, ignoring.', err);
    return [];
  }
}

/**
 * Saves the full users array to localStorage.
 * @param {Array<Object>} users
 */
function saveUsers(users) {
  localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(Array.isArray(users) ? users : []));
}

/**
 * Finds a user by username (case-insensitive).
 * Extra helper (not part of the required contract, safe to use).
 * @param {string} username
 * @returns {Object|null}
 */
function findUserByUsername(username) {
  if (!username) return null;
  const target = String(username).trim().toLowerCase();
  return getUsers().find(u => u.username.toLowerCase() === target) || null;
}

/**
 * Replaces a stored user (matched by username) with the given object.
 * Extra helper (not part of the required contract, safe to use).
 * @param {Object} updatedUser
 * @returns {boolean} true if the user was found and saved.
 */
function updateUser(updatedUser) {
  const users = getUsers();
  const index = users.findIndex(u => u.username === updatedUser.username);
  if (index === -1) return false;
  users[index] = updatedUser;
  saveUsers(users);
  return true;
}

/**
 * Reads the session cookie.
 * @returns {string|null} the active username, or null if no valid cookie.
 */
function getSessionCookie() {
  const prefix = SESSION_COOKIE_NAME + '=';
  const parts = document.cookie ? document.cookie.split(';') : [];
  for (const part of parts) {
    const cookie = part.trim();
    if (cookie.startsWith(prefix)) {
      const value = decodeURIComponent(cookie.substring(prefix.length));
      return value ? value : null;
    }
  }
  return null;
}

/**
 * Creates/refreshes the session cookie with both max-age and expires.
 * @param {string} username
 * @param {number} [maxAgeSeconds=3600]
 */
function setSessionCookie(username, maxAgeSeconds = DEFAULT_SESSION_SECONDS) {
  const expires = new Date(Date.now() + maxAgeSeconds * 1000).toUTCString();
  document.cookie =
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(username)}; ` +
    `max-age=${maxAgeSeconds}; expires=${expires}; path=/; SameSite=Lax`;
}

/**
 * Deletes the session cookie (logout).
 */
function clearSessionCookie() {
  document.cookie =
    `${SESSION_COOKIE_NAME}=; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
}

/**
 * Returns the full user object of the logged-in user.
 * @returns {Object|null} user object, or null if no session / user not found.
 */
function getCurrentUser() {
  const username = getSessionCookie();
  if (!username) return null;
  return getUsers().find(u => u.username === username) || null;
}

/**
 * Records a finished game round for the logged-in user:
 * appends an activity (with current timestamp) and adds score to totalScore.
 * @param {{gameId:string, gameName:string, difficulty:string, score:number, durationSec:number}} activity
 * @returns {Object|null} the updated user, or null if nobody is logged in.
 */
function recordGameActivity({ gameId, gameName, difficulty, score, durationSec }) {
  const username = getSessionCookie();
  if (!username) return null;

  const users = getUsers();
  const user = users.find(u => u.username === username);
  if (!user) return null;

  const safeScore = Number(score) || 0;
  if (!Array.isArray(user.activities)) user.activities = [];

  user.activities.push({
    gameId,
    gameName,
    difficulty,
    score: safeScore,
    durationSec: Number(durationSec) || 0,
    timestamp: new Date().toISOString()
  });
  user.totalScore = (Number(user.totalScore) || 0) + safeScore;

  saveUsers(users);
  return user;
}
