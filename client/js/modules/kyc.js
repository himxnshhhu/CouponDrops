/**
 * KYC verification — four-step wizard. Each step is validated in the browser;
 * the final step sends everything to the server, which stores only masked
 * document and bank numbers and puts the submission in the admin review queue.
 *
 * Document images and the selfie (camera or upload) are sent with the
 * submission and stored encrypted; only admins can open them for review.
 * DEMO BEHAVIOUR: no automated identity check is performed.
 */
import { POST } from '../api.js';
import { state } from '../state.js';
import { byId, qsa, markInvalid, readFields, validateFields, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { refreshUser } from '../session.js';
import { ico, catIcon } from '../utils/icons.js';

const STEPS = 4;
/** side ('front' | 'back' | 'selfie') → data URL */
const files = {};
let stream = null;
const MAX_BYTES = 5 * 1024 * 1024;

function currentStep() {
  const active = document.querySelector('.kyc-panel.active');
  return active ? Number(active.id.replace('kpanel-', '')) : 1;
}

function validatePanel(step) {
  const result = validateFields(byId('kpanel-' + step));
  if (!result.ok) {
    showToast(result.message, 'error');
    return false;
  }
  if (step === 2 && !files.front) {
    showToast('Please upload the front side of your ID.', 'error');
    return false;
  }
  if (step === 3 && !files.selfie) {
    showToast('Please take or upload a selfie holding your ID.', 'error');
    return false;
  }
  if (step === 4) {
    const acc = byId('kyc-acc');
    const confirm = byId('kyc-acc-confirm');
    if (acc && confirm && acc.value.trim() !== confirm.value.trim()) {
      markInvalid(confirm);
      confirm.focus();
      showToast('Account numbers do not match.', 'error');
      return false;
    }
  }
  return true;
}

function showStep(step) {
  qsa('.kyc-panel').forEach(p => p.classList.remove('active'));
  byId('kpanel-' + step)?.classList.add('active');
  for (let i = 1; i <= STEPS; i++) {
    const s = byId('kstep-' + i);
    if (!s) continue;
    s.classList.remove('active', 'done');
    if (i < step) s.classList.add('done');
    else if (i === step) s.classList.add('active');
  }
  for (let i = 1; i < STEPS; i++) byId('kcon-' + i)?.classList.toggle('done', i < step);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showDone(title, text) {
  qsa('.kyc-step').forEach(s => { s.classList.remove('active'); s.classList.add('done'); });
  qsa('.kyc-connector').forEach(c => c.classList.add('done'));
  qsa('.kyc-panel').forEach(p => p.classList.remove('active'));
  byId('kpanel-5')?.classList.add('active');
  byId('kyc-done-title').textContent = title;
  byId('kyc-done-text').textContent = text;
}

/** Page hook: show the current status instead of the form when already submitted. */
export function initKyc() {
  const status = state.user?.kycStatus;
  if (status === 'pending') showDone('KYC under review ⏳', "We're verifying your details. We'll notify you within 24–48 hours.");
  else if (status === 'approved') showDone('KYC approved ✅', 'You are verified. Withdrawals are unlocked in your Wallet.');
  else if (currentStep() === 5) showStep(1);
}

/** Move to `step`. Moving forward requires the current step to be complete. */
export function kycNext(step) {
  const from = currentStep();
  if (step > from && !validatePanel(from)) return;
  showStep(step);
}

const readAsDataUrl = file => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('Could not read that file.'));
  r.readAsDataURL(file);
});

function chooseFile(accept) {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files[0] || null);
    input.click();
  });
}

/** Front/back ID document picker. */
export async function pickKycFile(box) {
  const file = await chooseFile('image/jpeg,image/png,image/webp,application/pdf');
  if (!file) return;
  if (file.size > MAX_BYTES) { showToast('Files must be 5 MB or smaller.', 'error'); return; }
  files[box.dataset.side] = await readAsDataUrl(file);
  box.classList.add('is-done');
  box.querySelector('.upload-icon').innerHTML = ico('check-circle');
  box.querySelector('.upload-title').textContent = file.name;
  box.querySelector('.upload-sub').textContent = `${(file.size / 1024).toFixed(0)} KB · tap to change`;
  showToast('File attached!', 'success');
}

/* ===== Selfie: live camera with an upload fallback ===== */
function showSelfie(dataUrl) {
  files.selfie = dataUrl;
  stopCamera();
  byId('selfie-img').src = dataUrl;
  byId('selfie-img').hidden = false;
  byId('selfie-video').hidden = true;
  byId('selfie-placeholder').hidden = true;
  byId('selfie-actions').hidden = false;
  byId('selfie-continue').textContent = 'Continue →';
}

function stopCamera() {
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
}

export async function startSelfieCamera(btn) {
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('This browser cannot open the camera. Please upload a photo instead.', '');
    return;
  }
  await withBusy(btn, async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 } }, audio: false });
      const video = byId('selfie-video');
      video.srcObject = stream;
      await video.play();
      video.hidden = false;
      byId('selfie-placeholder').hidden = true;
      byId('selfie-continue').innerHTML = `${ico('camera')} Capture &amp; Continue`;
    } catch {
      showToast('Camera permission was blocked. You can upload a photo instead.', 'error');
    }
  });
}

export async function uploadSelfie() {
  const file = await chooseFile('image/jpeg,image/png,image/webp');
  if (!file) return;
  if (file.size > MAX_BYTES) { showToast('Photos must be 5 MB or smaller.', 'error'); return; }
  showSelfie(await readAsDataUrl(file));
}

export function retakeSelfie() {
  delete files.selfie;
  byId('selfie-img').hidden = true;
  byId('selfie-actions').hidden = true;
  byId('selfie-placeholder').hidden = false;
  byId('selfie-continue').innerHTML = `${ico('camera')} Capture &amp; Continue`;
}

/** Capture a frame if the camera is live, then go to the bank step. */
export function captureSelfieAndContinue() {
  const video = byId('selfie-video');
  if (stream && !video.hidden && video.videoWidth) {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    showSelfie(canvas.toDataURL('image/jpeg', 0.85));
  }
  kycNext(4);
}

export async function kycSubmit(btn) {
  if (!validatePanel(4)) return;
  const body = { ...readFields(byId('page-kyc')), documents: { front: files.front, back: files.back || '', selfie: files.selfie } };
  delete body.accountConfirm;
  await withBusy(btn, async () => {
    try {
      await POST('/kyc', body);
      stopCamera();
      showDone('KYC Submitted!', "Verification under review. We'll notify you within 24–48 hours.");
      showToast('KYC submitted successfully!', 'success');
      await refreshUser();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
