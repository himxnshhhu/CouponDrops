/**
 * DropBot's help knowledge base: platform rules plus summaries of the Terms of
 * Use and Privacy Policy. search() is a small keyword retriever (a lightweight
 * form of retrieval-augmented generation): the bot quotes these sections
 * instead of inventing policy.
 */
import { config } from '../config.js';

export const SECTIONS = [
  { title: 'Points value', text: `Points are Coupon Drops' currency. ${config.pointsPerRupee} pts are worth ₹1 when withdrawn. New members get ${config.signupBonus} welcome points; a referral gives both people ${config.referralBonus} pts. Points have no cash value outside Coupon Drops.` },
  { title: 'Buying coupons', text: 'Pick a coupon in the Shop, then pay with points (or the demo UPI option). The code is revealed instantly and saved in your Wallet. You get 10% of the coupon\'s points value back as cashback. You can also add several coupons to the Cart and check out in one go Checkout is all-or-nothing.' },
  { title: 'Swaps', text: 'On the Swap page, offer an active coupon from your wallet and choose one you want. If the coupon you want is worth more points, you pay the difference; if it is worth less, you get half the difference back. Swaps are instant and cannot be undone.' },
  { title: 'Uploading coupons', text: 'Upload an unused code from the Upload page. Every upload is reviewed by a moderator before it appears in the Shop. Each time someone buys your coupon you earn its points value (usually 80–150 pts). Duplicate or already-expired codes are rejected.' },
  { title: 'Withdrawals and KYC', text: `Withdrawals need approved KYC verification (Menu → KYC Verification: personal info, ID document, selfie, bank details). The minimum withdrawal is ${config.minWithdrawalPoints} pts. Review usually takes 24–48 hours. In this demo, payouts are simulated and no real money moves.` },
  { title: 'Trust score', text: 'Your trust score (0–100) grows with completed swaps, approved uploads, coupons that work, and approved KYC. Upheld reports against your uploads and "didn\'t work" votes lower it.' },
  { title: 'Reporting problems', text: 'Use Report Issue for invalid, expired, fake or duplicate coupons, or user misconduct. You get a report ID (RPT-XXXX) and our team reviews it within 24 hours. False reports may result in account penalties.' },
  { title: 'Coupon codes and security', text: 'Codes are stored encrypted and only shown to the person who bought them, in their Wallet. Nobody, including DropBot, can reveal a code you have not bought.' },
  { title: 'Terms: eligibility and accounts', text: 'You must be at least 18. One person may hold only one account; duplicate accounts may be terminated. Keep your login details confidential.' },
  { title: 'Terms: coupon policies', text: 'Only upload coupons you own or have the right to share. Do not upload expired, fake or fraudulent codes. Coupon Drops does not guarantee the validity of any coupon and may remove coupons at its discretion.' },
  { title: 'Terms: prohibited conduct', text: 'Prohibited: fraudulent, expired or stolen codes; multiple accounts to abuse points; hacking or reverse-engineering; harassing users; bots or scripts without permission.' },
  { title: 'Privacy: data collected', text: 'We collect account details, KYC documents (for verification only), masked bank details for withdrawals, platform activity, and device information for security. We do not sell personal data.' },
  { title: 'Privacy: your rights', text: 'You can access, correct or delete your data, and delete your account from Settings → Danger Zone. Contact privacy@coupondrops.in for privacy questions.' },
  { title: 'Account settings', text: 'Settings (Menu → Admin Settings) covers profile, username (changeable once every 30 days), password, two-factor authentication, notifications, privacy, payment methods, linked accounts, appearance (dark mode), language and region, help tickets and feedback.' },
];

const STOP = new Set('a an the is are do does i my me can how what when why to of for in on and or with you your it this that be will'.split(' '));
const words = s => s.toLowerCase().match(/[a-z0-9₹]+/g)?.filter(w => !STOP.has(w) && w.length > 1) ?? [];

export function search(question, limit = 3) {
  const q = new Set(words(question));
  return SECTIONS
    .map(s => {
      const hay = words(s.title + ' ' + s.text);
      const score = hay.reduce((n, w) => n + (q.has(w) ? 1 : 0), 0) + words(s.title).filter(w => q.has(w)).length * 2;
      return { ...s, score };
    })
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ title, text }) => ({ title, text }));
}
