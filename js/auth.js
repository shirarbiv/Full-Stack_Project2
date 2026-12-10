/**
 * MindArcade - auth.js
 * -----------------------------------------------------------------------------
 * Logic for pages/auth.html:
 *   - switching between the login and registration tabs
 *   - registration validation (required fields, email, password length/match,
 *     age, duplicate username/email) and saving the new user
 *   - login: counting wrong passwords, locking after MAX_LOGIN_ATTEMPTS,
 *     updating loginCount/lastLoginAt and creating the session cookie
 *   - detecting an already active session cookie
 * Depends on ../js/storage.js (must be loaded first).
 */

/** Wrong passwords allowed before the account is locked. */
const MAX_LOGIN_ATTEMPTS = 3;
/** Minimum password length for registration. */
const MIN_PASSWORD_LENGTH = 6;
/** Page to go to after a successful login/registration (owned by partner 2). */
const LOBBY_URL = './lobby.html';
/** Delay before redirecting, so the success message can be seen (ms). */
const REDIRECT_DELAY_MS = 900;

/** Simple email pattern: something@something.domain */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Username: 3-20 chars, English letters, digits, underscore. */
const USERNAME_REGEX = /^[A-Za-z0-9_]{3,20}$/;

/* ---------- DOM references ---------- */
const tabsEl = document.querySelector('.tabs');
const loginTab = document.getElementById('loginTab');
const registerTab = document.getElementById('registerTab');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const messageEl = document.getElementById('authMessage');
const activeSessionEl = document.getElementById('activeSession');
const activeUsernameEl = document.getElementById('activeUsername');
const switchAccountBtn = document.getElementById('switchAccountBtn');
const strengthBar = document.getElementById('strengthBar');

/* =============================================================================
 * UI helpers
 * ========================================================================== */

/**
 * Shows the general message box.
 * @param {string} text
 * @param {'error'|'success'|'warning'|'locked'} type
 */
function showMessage(text, type) {
  messageEl.textContent = text;
  messageEl.className = 'message ' + type;
}

/** Hides the general message box. */
function hideMessage() {
  messageEl.textContent = '';
  messageEl.className = 'message hidden';
}

/**
 * Marks a single field as invalid (or clears the error when message is empty).
 * @param {HTMLElement} input
 * @param {string} message
 */
function setFieldError(input, message) {
  const errorEl = document.querySelector(`.field-error[data-for="${input.id}"]`);
  if (errorEl) errorEl.textContent = message;
  input.classList.toggle('invalid', Boolean(message));
  input.classList.toggle('valid', !message && input.value.trim() !== '');
}

/**
 * Clears all field errors/valid marks inside a form.
 * @param {HTMLFormElement} form
 */
function clearFormErrors(form) {
  form.querySelectorAll('input, select').forEach(input => {
    input.classList.remove('invalid', 'valid');
  });
  form.querySelectorAll('.field-error').forEach(el => { el.textContent = ''; });
}

/**
 * Switches the visible form (login/register) and updates the tabs.
 * @param {'loginForm'|'registerForm'} formId
 */
function switchForm(formId) {
  const isRegister = formId === 'registerForm';
  loginForm.classList.toggle('active', !isRegister);
  registerForm.classList.toggle('active', isRegister);
  loginTab.classList.toggle('active', !isRegister);
  registerTab.classList.toggle('active', isRegister);
  loginTab.setAttribute('aria-selected', String(!isRegister));
  registerTab.setAttribute('aria-selected', String(isRegister));
  tabsEl.classList.toggle('register-active', isRegister);
  hideMessage();
  clearFormErrors(loginForm);
  clearFormErrors(registerForm);
}

/**
 * Enables/disables every control of a form (used while redirecting).
 * @param {HTMLFormElement} form
 * @param {boolean} disabled
 */
function setFormDisabled(form, disabled) {
  form.querySelectorAll('input, select, button').forEach(el => { el.disabled = disabled; });
}

/**
 * Updates the password strength bar (0-4 points: length, digit, case mix, symbol).
 * @param {string} password
 */
function updateStrengthBar(password) {
  let points = 0;
  if (password.length >= MIN_PASSWORD_LENGTH) points++;
  if (/\d/.test(password)) points++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points++;
  if (/[^A-Za-z0-9]/.test(password)) points++;
  const colors = ['#ff4d6d', '#ff4d6d', '#ffb547', '#00d4ff', '#2ee59d'];
  strengthBar.style.width = (points / 4) * 100 + '%';
  strengthBar.style.background = colors[points];
}

/** Redirects to the lobby after a short delay. */
function goToLobby() {
  setTimeout(() => { window.location.href = LOBBY_URL; }, REDIRECT_DELAY_MS);
}

/* =============================================================================
 * Registration
 * ========================================================================== */

/**
 * Validates the registration form.
 * @returns {Object|null} the clean field values, or null if something is invalid.
 */
function validateRegistration() {
  const fields = {
    fullName: document.getElementById('regFullName'),
    username: document.getElementById('regUsername'),
    email: document.getElementById('regEmail'),
    password: document.getElementById('regPassword'),
    confirm: document.getElementById('regConfirm'),
    age: document.getElementById('regAge'),
    interest: document.getElementById('regInterest')
  };
  const values = {
    fullName: fields.fullName.value.trim(),
    username: fields.username.value.trim(),
    email: fields.email.value.trim().toLowerCase(),
    password: fields.password.value,
    confirm: fields.confirm.value,
    age: Number(fields.age.value),
    interest: fields.interest.value
  };
  const users = getUsers();
  let isValid = true;

  /** Records an error on a field (empty message = valid). */
  const check = (input, message) => {
    setFieldError(input, message);
    if (message) isValid = false;
  };

  // Full name: at least two characters
  check(fields.fullName, values.fullName.length < 2 ? 'יש להזין שם מלא' : '');

  // Username: format + uniqueness
  let usernameError = '';
  if (!values.username) usernameError = 'יש להזין שם משתמש';
  else if (!USERNAME_REGEX.test(values.username)) usernameError = '3-20 תווים: אותיות באנגלית, ספרות או _';
  else if (users.some(u => u.username.toLowerCase() === values.username.toLowerCase())) usernameError = 'שם המשתמש כבר תפוס';
  check(fields.username, usernameError);

  // Email: format + uniqueness
  let emailError = '';
  if (!values.email) emailError = 'יש להזין אימייל';
  else if (!EMAIL_REGEX.test(values.email)) emailError = 'כתובת אימייל לא תקינה';
  else if (users.some(u => (u.email || '').toLowerCase() === values.email)) emailError = 'האימייל כבר רשום במערכת';
  check(fields.email, emailError);

  // Password length
  let passwordError = '';
  if (!values.password) passwordError = 'יש להזין סיסמה';
  else if (values.password.length < MIN_PASSWORD_LENGTH) passwordError = `לפחות ${MIN_PASSWORD_LENGTH} תווים`;
  check(fields.password, passwordError);

  // Password confirmation
  let confirmError = '';
  if (!values.confirm) confirmError = 'יש לאמת את הסיסמה';
  else if (values.confirm !== values.password) confirmError = 'הסיסמאות אינן תואמות';
  check(fields.confirm, confirmError);

  // Age: whole number 6-120
  const ageOk = Number.isInteger(values.age) && values.age >= 6 && values.age <= 120;
  check(fields.age, ageOk ? '' : 'גיל בין 6 ל-120');

  // Interest: must choose an option
  check(fields.interest, values.interest ? '' : 'יש לבחור תחום עניין');

  return isValid ? values : null;
}

/**
 * Handles the registration submit: validates, saves the user, opens a session.
 * @param {SubmitEvent} event
 */
function handleRegister(event) {
  event.preventDefault();
  hideMessage();

  const values = validateRegistration();
  if (!values) {
    showMessage('יש לתקן את השדות המסומנים.', 'error');
    return;
  }

  const now = new Date().toISOString();
  /** New user object, following the shared contract in storage.js */
  const newUser = {
    username: values.username,
    fullName: values.fullName,
    email: values.email,
    password: values.password,
    age: values.age,
    interest: values.interest,
    failedLoginAttempts: 0,
    isLocked: false,
    loginCount: 1,          // registration logs the user in
    lastLoginAt: now,
    totalScore: 0,
    activities: [],
    createdAt: now
  };

  const users = getUsers();
  users.push(newUser);
  saveUsers(users);
  setSessionCookie(newUser.username);

  setFormDisabled(registerForm, true);
  showMessage(`נרשמת בהצלחה, ${newUser.fullName}! מעבירים אותך ללובי...`, 'success');
  goToLobby();
}

/* =============================================================================
 * Login
 * ========================================================================== */

/**
 * Handles the login submit: checks existence, lock state and password,
 * counts failed attempts and locks the account after MAX_LOGIN_ATTEMPTS.
 * @param {SubmitEvent} event
 */
function handleLogin(event) {
  event.preventDefault();
  hideMessage();

  const usernameInput = document.getElementById('loginUsername');
  const passwordInput = document.getElementById('loginPassword');
  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  // Required fields
  setFieldError(usernameInput, username ? '' : 'יש להזין שם משתמש');
  setFieldError(passwordInput, password ? '' : 'יש להזין סיסמה');
  if (!username || !password) return;

  const users = getUsers();
  const user = users.find(u => u.username.toLowerCase() === username.toLowerCase());

  // 1. User exists?
  if (!user) {
    setFieldError(usernameInput, 'משתמש לא קיים');
    showMessage('שם המשתמש לא נמצא. אפשר להירשם בלשונית "הרשמה".', 'error');
    return;
  }

  // 2. Locked?
  if (user.isLocked === true) {
    showMessage(`🔒 החשבון "${user.username}" חסום עקב ${MAX_LOGIN_ATTEMPTS} ניסיונות כניסה שגויים. לא ניתן להתחבר.`, 'locked');
    return;
  }

  // 3. Wrong password -> count the attempt, lock when reaching the limit
  if (user.password !== password) {
    user.failedLoginAttempts = (Number(user.failedLoginAttempts) || 0) + 1;
    if (user.failedLoginAttempts >= MAX_LOGIN_ATTEMPTS) {
      user.isLocked = true;
    }
    saveUsers(users);

    passwordInput.value = '';
    setFieldError(passwordInput, 'סיסמה שגויה');

    if (user.isLocked) {
      showMessage(`🔒 הגעת ל-${MAX_LOGIN_ATTEMPTS} ניסיונות שגויים – החשבון ננעל.`, 'locked');
    } else {
      const left = MAX_LOGIN_ATTEMPTS - user.failedLoginAttempts;
      showMessage(`סיסמה שגויה. נותרו ${left} ${left === 1 ? 'ניסיון' : 'ניסיונות'} לפני חסימת החשבון.`, 'warning');
    }
    return;
  }

  // 4. Success -> reset attempts, update stats, open session
  user.failedLoginAttempts = 0;
  user.loginCount = (Number(user.loginCount) || 0) + 1;
  user.lastLoginAt = new Date().toISOString();
  saveUsers(users);
  setSessionCookie(user.username);

  setFieldError(usernameInput, '');
  setFieldError(passwordInput, '');
  setFormDisabled(loginForm, true);
  showMessage(`ברוך/ה השב/ה, ${user.fullName}! מעבירים אותך ללובי...`, 'success');
  goToLobby();
}

/* =============================================================================
 * Active session
 * ========================================================================== */

/**
 * On page load: if a valid session cookie exists, show the "already logged in"
 * panel with quick links. A cookie pointing to a deleted user is cleared.
 */
function checkActiveSession() {
  const username = getSessionCookie();
  if (!username) return;

  const user = getCurrentUser();
  if (!user) {
    clearSessionCookie();
    return;
  }
  activeUsernameEl.textContent = `${user.fullName} (${user.username})`;
  activeSessionEl.classList.remove('hidden');
}

/** Logs out the current session so the user can sign in with another account. */
function handleSwitchAccount() {
  clearSessionCookie();
  activeSessionEl.classList.add('hidden');
  switchForm('loginForm');
  showMessage('התנתקת בהצלחה. אפשר להתחבר בחשבון אחר.', 'success');
  document.getElementById('loginUsername').focus();
}

/* =============================================================================
 * Event wiring
 * ========================================================================== */

/** Registers all event listeners for the page. */
function initAuthPage() {
  // Tabs + "switch" links
  [loginTab, registerTab].forEach(tab => {
    tab.addEventListener('click', () => switchForm(tab.dataset.target));
  });
  document.querySelectorAll('.switch-link').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      switchForm(link.dataset.target);
    });
  });

  // Show/hide password buttons
  document.querySelectorAll('.toggle-password').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.input);
      input.type = input.type === 'password' ? 'text' : 'password';
    });
  });

  // Clear a field's error as soon as the user edits it
  document.querySelectorAll('.auth-form input, .auth-form select').forEach(input => {
    input.addEventListener('input', () => {
      if (input.classList.contains('invalid')) setFieldError(input, '');
    });
  });

  document.getElementById('regPassword').addEventListener('input', e => updateStrengthBar(e.target.value));

  loginForm.addEventListener('submit', handleLogin);
  registerForm.addEventListener('submit', handleRegister);
  switchAccountBtn.addEventListener('click', handleSwitchAccount);

  checkActiveSession();
}

initAuthPage();
