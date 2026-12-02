/**
 * Account settings ("Admin Settings" page). Every section reads from and saves
 * to /api/account, so changes persist across logins and devices.
 *
 * Two-step verification uses real authenticator-app codes (TOTP); profile
 * photos are resized in the browser and stored on the server.
 * DEMO BEHAVIOUR: "linked" Google is a stored flag only (no OAuth).
 */
import { GET, POST, PATCH, DELETE } from '../api.js';
import { state } from '../state.js';
import { byId, esc, qsa, readFields, validateFields, resetFields, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { refreshUser, setUser } from '../session.js';
import { showPage } from '../navigation.js';
import { openModal, closeModal } from './modal.js';
import { applyTheme } from './theme.js';
import { ico, catIcon } from '../utils/icons.js';

const section = id => byId('admin-' + id);

export function switchAdmin(link, name) {
  const target = section(name);
  if (!target) return;
  qsa('.admin-nav a').forEach(a => a.classList.remove('active'));
  link?.classList.add('active');
  qsa('.admin-section').forEach(s => s.classList.remove('active'));
  target.classList.add('active');
  if (name === 'payment') renderPaymentMethods();
}

/** Page hook: fill every section from the logged-in user's profile. */
export function initSettings() {
  const u = state.user;
  if (!u) return;
  const set = (root, field, value) => { const el = root.querySelector(`[data-field="${field}"]`); if (el) el.value = value ?? ''; };
  const profile = section('profile');
  set(profile, 'firstName', u.firstName);
  set(profile, 'lastName', u.lastName);
  set(profile, 'email', u.email);
  set(profile, 'phone', u.phone);
  set(profile, 'bio', u.bio);
  byId('current-username').value = '@' + u.username;
  const region = section('language');
  for (const f of ['language', 'currency', 'timezone', 'dateFormat']) set(region, f, u.prefs[f]);

  byId('pref-notify').checked = u.prefs.notifyEnabled;
  byId('pref-privacy').checked = u.prefs.privacyPublic;
  byId('pref-dark').checked = u.prefs.theme === 'dark';
  renderTfaStatus(u.prefs.tfaEnabled);
  qsa('.tfa-method').forEach(m => m.classList.toggle('selected', m.dataset.method === 'app'));
  renderAvatar(u);
  const g = byId('pref-google');
  g.dataset.connected = String(u.prefs.linkedGoogle);
  g.textContent = u.prefs.linkedGoogle ? 'disconnect' : 'connect';
  g.classList.toggle('btn-primary', !u.prefs.linkedGoogle);
  g.classList.toggle('btn-outline', u.prefs.linkedGoogle);
  if (section('payment').classList.contains('active')) renderPaymentMethods();
}

async function save(fn, success) {
  try {
    await fn();
    if (success) showToast(success, 'success');
    await refreshUser();
    initSettings();
    return true;
  } catch (err) {
    showToast(err.message, 'error');
    return false;
  }
}

function validated(root) {
  const r = validateFields(root);
  if (!r.ok) showToast(r.message, 'error');
  return r.ok;
}

export async function saveProfile(btn) {
  const root = section('profile');
  if (!validated(root)) return;
  await withBusy(btn, () => save(() => PATCH('/account/profile', readFields(root)), 'Profile updated!'));
}

export async function saveUsername(btn) {
  const root = section('username');
  if (!validated(root)) return;
  await withBusy(btn, async () => {
    if (await save(() => POST('/account/username', readFields(root)), 'Username updated!')) resetFields(root);
    byId('current-username').value = '@' + state.user.username;
  });
}

export async function savePassword(btn) {
  const root = section('password');
  if (!validated(root)) return;
  const body = { current: byId('curr-pw').value, next: byId('new-pw').value, confirm: byId('conf-pw').value };
  await withBusy(btn, async () => {
    try {
      await POST('/account/password', body);
      ['curr-pw', 'new-pw', 'conf-pw'].forEach(id => { byId(id).value = ''; });
      showToast('Password changed successfully!', 'success');
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export function savePref(key, value, message) {
  const labels = { notifyEnabled: 'Notifications', privacyPublic: 'Swap feed visibility' };
  return save(() => PATCH('/account/preferences', { [key]: value }), message || `${labels[key] || 'Preference'} saved`);
}

/* ===== Two-factor authentication (authenticator app) ===== */
function renderTfaStatus(on) {
  const status = byId('tfa-status');
  if (status) {
    status.textContent = on ? 'Enabled' : 'Disabled';
    status.style.color = on ? 'var(--green)' : 'var(--danger)';
  }
  const btn = byId('tfa-action');
  if (btn) {
    btn.textContent = on ? 'Turn off' : 'Turn on';
    btn.className = `btn btn-sm ${on ? 'btn-outline' : 'btn-primary'}`;
  }
}

/** Turn on → QR setup modal; turn off → confirm with password + code. */
export async function toggleTFA() {
  if (state.user?.prefs.tfaEnabled) {
    openModal('Turn off two-step verification', `
      <p style="font-size:14px;color:var(--muted);line-height:1.7;margin-bottom:16px">Confirm it's you. Your account will then be protected by your password only.</p>
      <div class="form-group"><label class="form-label">Password <span class="req">*</span></label><input class="form-input" type="password" id="tfa-off-pw" autocomplete="current-password"></div>
      <div class="form-group"><label class="form-label">Code from your app <span class="req">*</span></label><input class="form-input otp-input" id="tfa-off-code" inputmode="numeric" maxlength="7" placeholder="123 456"></div>
      <button class="btn btn-danger btn-full" onclick="disableTfa(this)">Turn off 2FA</button>`);
    return;
  }
  try {
    const r = await POST('/account/2fa/setup');
    openModal('Set up two-step verification', `
      <ol class="tfa-steps">
        <li>Open an authenticator app (Google Authenticator, Authy, Microsoft Authenticator…).</li>
        <li>Scan this QR code, or enter the key manually.</li>
        <li>Type the 6-digit code it shows.</li>
      </ol>
      <div class="tfa-qr"><img src="${r.qr}" alt="QR code for your authenticator app" width="200" height="200"></div>
      <div class="tfa-key"><span>Setup key</span><code>${esc(r.secret)}</code></div>
      <div class="form-group"><label class="form-label">6-digit code <span class="req">*</span></label><input class="form-input otp-input" id="tfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" onkeydown="if(event.key==='Enter')enableTfa(document.getElementById('tfa-enable-btn'))"></div>
      <button class="btn btn-primary btn-full" id="tfa-enable-btn" onclick="enableTfa(this)">Verify &amp; turn on</button>`);
  } catch (err) { showToast(err.message, 'error'); }
}

export async function enableTfa(btn) {
  const code = byId('tfa-code').value.replace(/\s/g, '');
  await withBusy(btn, async () => {
    try {
      await POST('/account/2fa/enable', { code });
      closeModal();
      showToast('🛡️ Two-step verification is on. You will need a code at login.', 'success');
      await refreshUser();
      initSettings();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export async function disableTfa(btn) {
  await withBusy(btn, async () => {
    try {
      await POST('/account/2fa/disable', { password: byId('tfa-off-pw').value, code: byId('tfa-off-code').value.replace(/\s/g, '') });
      closeModal();
      showToast('Two-step verification turned off.', '');
      await refreshUser();
      initSettings();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export function selectTFA(el) {
  if (el.dataset.method !== 'app') {
    showToast('Only authenticator apps are supported in this version. SMS, email and hardware keys need paid delivery services.', '');
    return;
  }
  qsa('.tfa-method').forEach(m => m.classList.toggle('selected', m === el));
}

/* ===== Profile photo ===== */
function renderAvatar(u) {
  const photo = byId('profile-photo');
  if (photo) photo.innerHTML = u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="Your profile photo">` : ico('user');
  const remove = byId('remove-photo-btn');
  if (remove) remove.hidden = !u.avatarUrl;
}

/** Resize to a 256px square JPEG in the browser, then upload. */
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => reject(new Error('That file is not an image we can read.'));
    img.src = URL.createObjectURL(file);
  });
}

export function pickAvatar(btn) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/webp';
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { showToast('Please choose an image under 8 MB.', 'error'); return; }
    await withBusy(btn, async () => {
      try {
        const image = await resizeImage(file);
        await POST('/account/avatar', { image });
        showToast('Profile photo updated!', 'success');
        await refreshUser();
        initSettings();
      } catch (err) { showToast(err.message, 'error'); }
    });
  };
  input.click();
}

export async function removeAvatar(btn) {
  await withBusy(btn, async () => {
    try {
      await DELETE('/account/avatar');
      showToast('Profile photo removed.', '');
      await refreshUser();
      initSettings();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export function toggleLinkedAccount(btn) {
  const connected = btn.dataset.connected === 'true';
  savePref('linkedGoogle', !connected, connected ? 'Google disconnected' : 'Google connected!');
}

export function setThemeFromToggle(dark) {
  applyTheme(dark ? 'dark' : 'light');
}

export async function saveRegion(btn) {
  await withBusy(btn, () => save(() => PATCH('/account/preferences', readFields(section('language'))), 'Regional settings saved!'));
}

/* ===== Payment methods ===== */
async function renderPaymentMethods() {
  const list = byId('payment-methods-list');
  if (!list) return;
  try {
    const { methods } = await GET('/account/payment-methods');
    list.innerHTML = methods.length ? methods.map(m => `
      <div class="card" style="margin-bottom:14px;display:flex;align-items:center;gap:14px">
        <div style="font-size:28px;color:var(--green)">${ico(m.kind === 'card' ? 'card' : 'bank')}</div>
        <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:14px;color:var(--dark)">${esc(m.label)}</div><div style="font-size:12px;color:var(--muted)">${esc(m.detail)}</div></div>
        ${m.is_primary ? '<span class="badge badge-green">Primary</span>' : ''}
        <button class="btn btn-outline btn-sm" onclick="removePaymentMethod(${m.id},this)">Remove</button>
      </div>`).join('') : '<p style="font-size:14px;color:var(--muted);margin-bottom:16px">No saved payment methods.</p>';
  } catch (err) { showToast(err.message, 'error'); }
}

export async function removePaymentMethod(id, btn) {
  await withBusy(btn, async () => {
    try {
      await DELETE(`/account/payment-methods/${id}`);
      showToast('Payment method removed', '');
      await renderPaymentMethods();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export function openAddPayment() {
  openModal('+ Add Payment Method', `
    <div class="payment-opts" style="margin-bottom:16px">
      <div class="pay-opt selected" data-kind="upi" onclick="this.parentNode.querySelectorAll('.pay-opt').forEach(o=>o.classList.remove('selected'));this.classList.add('selected');document.getElementById('pm-value').placeholder='yourname@upi'">🏦 UPI ID</div>
      <div class="pay-opt" data-kind="card" onclick="this.parentNode.querySelectorAll('.pay-opt').forEach(o=>o.classList.remove('selected'));this.classList.add('selected');document.getElementById('pm-value').placeholder='Card number'">💳 Card</div>
    </div>
    <div class="form-group"><label class="form-label">Details <span class="req">*</span></label><input class="form-input" id="pm-value" placeholder="yourname@upi"><div class="form-hint">Only a masked version is stored. Nothing is ever charged in this demo.</div></div>
    <button class="btn btn-primary btn-full" onclick="addPaymentMethod(this)">Save</button>`);
}

export async function addPaymentMethod(btn) {
  const kind = document.querySelector('#app-modal .pay-opt.selected')?.dataset.kind || 'upi';
  await withBusy(btn, async () => {
    try {
      await POST('/account/payment-methods', { kind, value: byId('pm-value').value });
      closeModal();
      showToast('Payment method saved', 'success');
      await renderPaymentMethods();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

/* ===== Support & feedback ===== */
export async function submitTicket(btn) {
  const root = section('help');
  if (!validated(root)) return;
  await withBusy(btn, async () => {
    try {
      const r = await POST('/account/support', readFields(root));
      resetFields(root);
      showToast(`Support ticket ${r.ticket} submitted!`, 'success');
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export async function submitFeedback(btn) {
  const root = section('feedback');
  if (!validated(root)) return;
  await withBusy(btn, async () => {
    try {
      await POST('/account/feedback', readFields(root));
      root.querySelector('[data-field="message"]').value = '';
      showToast('Thank you for your feedback!', 'success');
    } catch (err) { showToast(err.message, 'error'); }
  });
}

/* ===== Danger zone ===== */
export function deleteAccount() {
  openModal('⚠️ Delete account', `
    <p style="font-size:14px;color:var(--muted);line-height:1.7;margin-bottom:16px">This permanently deletes your profile, wallet, cart and chat history. <strong>This cannot be undone.</strong></p>
    <div class="form-group"><label class="form-label">Enter your password to confirm <span class="req">*</span></label><input class="form-input" type="password" id="delete-pw" autocomplete="current-password"></div>
    <button class="btn btn-danger btn-full" onclick="confirmDeleteAccount(this)">Delete my account permanently</button>`);
}

export async function confirmDeleteAccount(btn) {
  await withBusy(btn, async () => {
    try {
      await DELETE('/account', { password: byId('delete-pw').value });
      closeModal();
      setUser(null);
      showToast('Your account has been deleted.', '');
      showPage('home');
    } catch (err) { showToast(err.message, 'error'); }
  });
}
