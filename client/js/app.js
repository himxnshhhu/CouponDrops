/**
 * Coupon Drops — application entry point.
 *
 * Boot sequence:
 *   1. Apply the saved theme (before anything renders).
 *   2. Load the HTML fragments (navbar, pages, footer, modals, chatbot).
 *   3. Expose the public action API on `window` for the markup's inline
 *      handlers (the same function names the original build used, plus new ones).
 *   4. Register per-page render hooks, restore the session, connect realtime.
 */
import { loadFragments } from './utils/loader.js';
import { showToast } from './utils/toast.js';
import { state } from './state.js';
import { showPage, onPageShow, toggleMoreMenu, closeMoreMenu, initNavigation, pageFromHash } from './navigation.js';
import { loadSession, onSessionChange, logout } from './session.js';
import { connectRealtime } from './realtime.js';
import { setFilter, filterShop, renderShop, renderShopDebounced, loadCatalogue } from './modules/shop.js';
import { addToCart, removeFromCart, updateCartCount, renderCart, checkoutCart, loadCart } from './modules/cart.js';
import { openPurchase, selectPay, completePurchase } from './modules/purchase.js';
import { updateWalletCount, renderWallet, copyCode, markUsed, voteCoupon, openWithdraw, updateWithdrawPreview, submitWithdraw, loadWallet } from './modules/wallet.js';
import { initSwap, initSwapModal, openSwapSelectModal, selectSwapItem, closeSwapModal, executeSwap, renderLiveFeed } from './modules/swap.js';
import {
  switchDashTab, initDashboard, renderSavingsChart, renderRecentTx, renderCatBreakdown, renderTrendingMini,
  renderFullHistory, renderPtsChart, renderCatPie, renderWeeklyChart, renderFullTrending, renderNews,
} from './modules/dashboard.js';
import {
  kycNext, kycSubmit, initKyc, pickKycFile, startSelfieCamera, uploadSelfie, retakeSelfie, captureSelfieAndContinue,
} from './modules/kyc.js';
import { selectReportType, submitReport, resetReport } from './modules/reports.js';
import { handleUpload } from './modules/upload.js';
import {
  doLogin, doSignup, togglePw, verifyLogin2fa, cancelLogin2fa, socialSignIn, initReset, requestReset, submitReset,
} from './modules/authentication.js';
import {
  switchAdmin, selectTFA, toggleTFA, toggleLinkedAccount, deleteAccount, confirmDeleteAccount, initSettings,
  saveProfile, saveUsername, savePassword, savePref, setThemeFromToggle, saveRegion, openAddPayment,
  addPaymentMethod, removePaymentMethod, submitTicket, submitFeedback, enableTfa, disableTfa, pickAvatar, removeAvatar,
} from './modules/admin.js';
import { initConsole, switchConsoleTab, moderate, resolveReport, closeTicket, publishNews, deleteNews, openKycDoc } from './modules/console.js';
import { openModal, closeModal, initModal } from './modules/modal.js';
import { initialTheme, toggleTheme } from './modules/theme.js';
import { loadNotifications, toggleNotifications, closeNotifications, markNotificationsRead, initNotifications } from './modules/notifications.js';
import { openChat, toggleChat, sendChat, sendChatSuggestion, clearChat, initChat, resetChat } from './modules/chatbot.js';
import { openPalette, closePalette, paletteHover, paletteRun, initPalette } from './modules/palette.js';
import { initMotion, revealPage } from './modules/motion.js';
import { renderStats } from './modules/stats.js';
import { updateUploadEstimate } from './modules/upload.js';

initialTheme();

/**
 * Public action API. Every function referenced from HTML attributes or from
 * markup generated at runtime must be listed here.
 */
const actions = {
  // navigation & session
  showPage, toggleMoreMenu, closeMoreMenu, logout,
  // shop & purchase
  setFilter, filterShop, renderShop, renderShopDebounced, openPurchase, selectPay, completePurchase,
  // cart
  addToCart, removeFromCart, updateCartCount, renderCart, checkoutCart,
  // wallet
  updateWalletCount, renderWallet, copyCode, markUsed, voteCoupon, openWithdraw, updateWithdrawPreview, submitWithdraw,
  // swap
  initSwap, openSwapSelectModal, selectSwapItem, closeSwapModal, executeSwap, renderLiveFeed,
  // dashboard
  switchDashTab, initDashboard, renderSavingsChart, renderRecentTx, renderCatBreakdown,
  renderTrendingMini, renderFullHistory, renderPtsChart, renderCatPie, renderWeeklyChart,
  renderFullTrending, renderNews,
  // kyc, report, upload
  updateUploadEstimate,
  kycNext, kycSubmit, pickKycFile, startSelfieCamera, uploadSelfie, retakeSelfie, captureSelfieAndContinue, selectReportType, submitReport, resetReport, handleUpload,
  // auth
  doLogin, doSignup, togglePw, verifyLogin2fa, cancelLogin2fa, socialSignIn, requestReset, submitReset,
  // settings
  switchAdmin, selectTFA, toggleTFA, toggleLinkedAccount, deleteAccount, confirmDeleteAccount,
  saveProfile, saveUsername, savePassword, savePref, setThemeFromToggle, saveRegion,
  openAddPayment, addPaymentMethod, removePaymentMethod, submitTicket, submitFeedback,
  enableTfa, disableTfa, pickAvatar, removeAvatar,
  // admin console
  switchConsoleTab, moderate, resolveReport, closeTicket, publishNews, deleteNews, openKycDoc,
  // UI
  openModal, closeModal, toggleTheme, toggleNotifications, closeNotifications, markNotificationsRead,
  openChat, toggleChat, sendChat, sendChatSuggestion, clearChat,
  openPalette, closePalette, paletteHover, paletteRun,
  showToast,
};

function registerPageHooks() {
  onPageShow('shop', renderShop);
  onPageShow('cart', renderCart);
  onPageShow('wallet', renderWallet);
  onPageShow('dashboard', initDashboard);
  onPageShow('swap', initSwap);
  onPageShow('kyc', initKyc);
  onPageShow('admin', initSettings);
  onPageShow('console', initConsole);
  onPageShow('reset', initReset);
  onPageShow('home', renderStats);
  onPageShow('about', renderStats);
  document.querySelectorAll('.page').forEach(p => {
    const name = p.id.replace('page-', '');
    onPageShow(name, () => requestAnimationFrame(() => revealPage(name)));
  });
}

function showBootError(err) {
  console.error('[Coupon Drops] Failed to start:', err);
  const notice = document.getElementById('boot-notice');
  if (!notice) return;
  notice.style.animation = 'none';
  notice.style.opacity = '1';
  notice.style.pointerEvents = 'auto';
  const strong = notice.querySelector('strong');
  if (strong) strong.textContent = 'Coupon Drops could not load';
}

async function boot() {
  try {
    await loadFragments();
  } catch (err) {
    showBootError(err);
    return;
  }

  Object.assign(window, actions);
  registerPageHooks();
  initNavigation();
  initSwapModal();
  initModal();
  initNotifications();
  initPalette();
  initChat();
  initialTheme(); // re-sync the menu label now that the navbar exists
  initMotion();

  onSessionChange(() => {
    connectRealtime();
    resetChat();
    Promise.all([loadCart(), loadWallet(), loadNotifications()]).catch(() => {});
  });

  try {
    await loadSession();
  } catch (err) {
    showToast(err.message, 'error');
  }
  if (state.user) loadCatalogue().catch(() => {});

  const start = pageFromHash();
  if (!state.user) showPage(start && ['login', 'signup', 'reset', 'privacy', 'terms'].includes(start) ? start : 'login', { fromHistory: true });
  else if (start && start !== 'home') showPage(start, { fromHistory: true });
  else history.replaceState({ page: 'home' }, '', location.pathname + location.search);

  document.getElementById('boot-notice')?.remove();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
