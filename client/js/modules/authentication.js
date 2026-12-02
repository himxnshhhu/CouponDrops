/**
 * Log in (with optional two-step verification), sign up, forgot / reset
 * password. The server stores only bcrypt hashes and sets an httpOnly
 * session cookie; "Remember me" keeps it for 30 days.
 *
 * Social sign-in (Google/Apple) needs OAuth credentials from those companies,
 * which this project does not have, so those buttons explain that instead.
 */
import { POST } from '../api.js';
import { showPage } from '../navigation.js';
import { byId, markInvalid, readFields, validateFields, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { afterLogin, setUser } from '../session.js';
import { celebrate } from './motion.js';
import { ico, catIcon } from '../utils/icons.js';

let twoFactorToken = null;

function finishLogin(user, message) {
  byId('login-pw').value = '';
  setUser(user);
  showToast(message, 'success');
  setTimeout(afterLogin, 350);
}

export async function doLogin(btn) {
  const result = validateFields(byId('login-step-1'));
  if (!result.ok) { showToast(result.message, 'error'); return; }
  await withBusy(btn, async () => {
    try {
      const r = await POST('/auth/login', {
        email: byId('login-email').value.trim(),
        password: byId('login-pw').value,
        remember: byId('login-remember').checked,
      });
      if (r.twoFactorRequired) {
        twoFactorToken = r.twoFactorToken;
        byId('login-step-1').hidden = true;
        byId('login-step-2').hidden = false;
        setTimeout(() => byId('login-otp').focus(), 50);
        return;
      }
      finishLogin(r.user, `✅ Welcome back, ${r.user.firstName}!`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

export async function verifyLogin2fa(btn) {
  const input = byId('login-otp');
  const code = input.value.replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) { markInvalid(input); showToast('Enter the 6-digit code from your authenticator app.', 'error'); return; }
  await withBusy(btn, async () => {
    try {
      const { user } = await POST('/auth/login/2fa', { token: twoFactorToken, code });
      twoFactorToken = null;
      input.value = '';
      cancelLogin2fa();
      finishLogin(user, `✅ Verified. Welcome back, ${user.firstName}!`);
    } catch (err) {
      markInvalid(input);
      showToast(err.message, 'error');
      if (err.status === 401 && /expired/i.test(err.message)) cancelLogin2fa();
    }
  });
}

export function cancelLogin2fa() {
  twoFactorToken = null;
  byId('login-step-1').hidden = false;
  byId('login-step-2').hidden = true;
}

export function socialSignIn(provider) {
  showToast(`${provider} sign-in isn't connected in this version. Please use your email and password.`, '');
}

export async function doSignup(btn) {
  const page = byId('page-signup');
  const result = validateFields(page);
  if (!result.ok) { showToast(result.message, 'error'); return; }
  const agreeBox = byId('agree-terms');
  if (agreeBox && !agreeBox.checked) {
    showToast('Please accept the Terms of Use to continue.', 'error');
    return;
  }
  await withBusy(btn, async () => {
    try {
      const f = readFields(page);
      const { user } = await POST('/auth/signup', {
        ...f, acceptTerms: true, marketing: byId('agree-marketing')?.checked || false,
      });
      setUser(user);
      celebrate();
      showToast(`🎉 Account created! ${user.points} welcome points added.`, 'success');
      setTimeout(afterLogin, 400);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

export function togglePw(id, btn) {
  const input = byId(id);
  if (!input) return;
  const isText = input.type === 'text';
  input.type = isText ? 'password' : 'text';
  if (btn) {
    btn.innerHTML = ico(isText ? 'eye' : 'eye-off');
    btn.setAttribute('aria-label', isText ? 'Show password' : 'Hide password');
  }
}

/* ===== Forgot / reset password ===== */
const resetToken = () => new URLSearchParams(location.hash.split('?')[1] || '').get('token');

/** Page hook: show the "new password" form when the URL carries a reset token. */
export function initReset() {
  const token = resetToken();
  byId('reset-request').hidden = !!token;
  byId('reset-set').hidden = !token;
  byId('reset-sent').hidden = true;
}

export async function requestReset(btn) {
  const input = byId('reset-email');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) {
    markInvalid(input);
    showToast('Please enter a valid email address.', 'error');
    return;
  }
  await withBusy(btn, async () => {
    try {
      await POST('/auth/forgot', { email: input.value.trim() });
      byId('reset-sent').hidden = false;
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

export async function submitReset(btn) {
  const pw = byId('reset-pw');
  const pw2 = byId('reset-pw2');
  if (pw.value.length < 8) { markInvalid(pw); showToast('Password must be at least 8 characters.', 'error'); return; }
  if (pw.value !== pw2.value) { markInvalid(pw2); showToast('The passwords do not match.', 'error'); return; }
  await withBusy(btn, async () => {
    try {
      const { user } = await POST('/auth/reset', { token: resetToken(), password: pw.value });
      pw.value = '';
      pw2.value = '';
      history.replaceState(null, '', '#/dashboard');
      setUser(user);
      showToast('🔒 Password updated. You are signed in.', 'success');
      showPage('dashboard');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
