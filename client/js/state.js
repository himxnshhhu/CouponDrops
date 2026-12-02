/**
 * Client-side state. The server (SQLite database) is the source of truth;
 * these are caches of the last API responses plus pure UI state.
 */
export const state = {
  /** Logged-in user profile from /api/auth/me, or null. */
  user: null,
  /** Server config: { chatMode, pointsPerRupee, minWithdrawalPoints }. */
  config: { chatMode: 'offline', pointsPerRupee: 10, minWithdrawalPoints: 500 },

  /** Last fetched catalogue (used by swap "want" picker and the command palette). */
  coupons: [],
  cart: { items: [], total: 0 },
  wallet: { summary: null, items: [] },

  ui: {
    shopFilter: 'All',
    selectedCoupon: null,
    paymentMethod: 'points',
    pendingPage: null, // page to open after logging in
  },

  swap: {
    mode: null,  // 'offer' | 'want'
    offer: null, // wallet item
    want: null,  // catalogue coupon
  },
};

/** Coupons in the wallet that can still be used or swapped. */
export const activeWalletItems = () => state.wallet.items.filter(i => i.status === 'active');
