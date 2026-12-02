/**
 * Seed data.
 *
 * The 20 coupons are the original Coupon Drops catalogue. Their expiry dates
 * were fixed calendar dates in spring 2026; here each keeps its original
 * distance from the catalogue's 31 Mar 2026 baseline (`expDays`), counted from
 * the day the database is seeded, so the shop is never full of expired coupons.
 * `estSaving` is an estimated rupee saving used for the "Total saved" stats.
 */
export const COUPONS = [
  {brand:'Swiggy',cat:'Food',icon:'🛍',code:'SWGY40NOW',disc:'40% OFF',expDays:30,pts:120,cost:80,estSaving:160,desc:'Get 40% off on your first 3 orders. Min order ₹199.'},
  {brand:'Zomato',cat:'Food',icon:'🍕',code:'ZOM50FIRST',disc:'50% OFF',expDays:45,pts:150,cost:100,estSaving:100,desc:'50% off up to ₹100 on first order. No min order.'},
  {brand:'Blinkit',cat:'Food',icon:'⚡',code:'BLINK100GRO',disc:'₹100 OFF',expDays:22,pts:75,cost:50,estSaving:100,desc:'₹100 off on groceries above ₹299.'},
  {brand:'Amazon',cat:'E-Commerce',icon:'📦',code:'AMZN200OFF',disc:'₹200 OFF',expDays:20,pts:90,cost:60,estSaving:200,desc:'₹200 off on orders above ₹999.'},
  {brand:'Flipkart',cat:'E-Commerce',icon:'🛒',code:'FK15SAVE',disc:'15% OFF',expDays:35,pts:70,cost:50,estSaving:300,desc:'15% off on electronics. Max discount ₹500.'},
  {brand:'Meesho',cat:'E-Commerce',icon:'🏷',code:'MEE10SHOP',disc:'10% OFF',expDays:40,pts:60,cost:40,estSaving:60,desc:'10% off sitewide. No minimum order value.'},
  {brand:'Netflix',cat:'Subscription',icon:'🎬',code:'NF1MFREE',disc:'1 Month Free',expDays:62,pts:200,cost:160,estSaving:199,desc:'Get 1 month free on annual subscription.'},
  {brand:'Spotify',cat:'Subscription',icon:'🎵',code:'SPOT3FREE',disc:'3 Months Free',expDays:50,pts:180,cost:140,estSaving:357,desc:'3 months free Spotify Premium for new users.'},
  {brand:'Hotstar',cat:'Subscription',icon:'🌟',code:'HOTSTAR50',disc:'50% OFF',expDays:28,pts:120,cost:90,estSaving:450,desc:'50% off on annual Disney+ Hotstar plan.'},
  {brand:'MakeMyTrip',cat:'Travel',icon:'✈️',code:'MMT500FLY',disc:'₹500 OFF',expDays:25,pts:130,cost:90,estSaving:500,desc:'₹500 off on flight bookings above ₹3000.'},
  {brand:'OYO',cat:'Travel',icon:'🏨',code:'OYO20STAY',disc:'20% OFF',expDays:40,pts:100,cost:70,estSaving:400,desc:'20% off on hotel bookings. Min stay 2 nights.'},
  {brand:'IRCTC',cat:'Travel',icon:'🚂',code:'IRCTC100',disc:'₹100 OFF',expDays:38,pts:85,cost:55,estSaving:100,desc:'₹100 off on train ticket booking above ₹500.'},
  {brand:'PharmEasy',cat:'Health',icon:'💊',code:'PHARMA15',disc:'15% OFF',expDays:28,pts:80,cost:55,estSaving:90,desc:'15% off on medicines and health products.'},
  {brand:'1mg',cat:'Health',icon:'🩺',code:'MG20HEALTH',disc:'20% OFF',expDays:38,pts:95,cost:65,estSaving:120,desc:'20% off on your first order. No minimum.'},
  {brand:'Steam',cat:'Gaming',icon:'🎮',code:'STEAM25PCG',disc:'25% OFF',expDays:15,pts:110,cost:80,estSaving:250,desc:'25% off on selected PC games.'},
  {brand:'Garena',cat:'Gaming',icon:'🔥',code:'FF100COINS',disc:'100 Diamonds',expDays:35,pts:90,cost:65,estSaving:80,desc:'100 free diamonds on Free Fire top-up.'},
  {brand:'Myntra',cat:'Fashion',icon:'👗',code:'MYN30STYLE',disc:'30% OFF',expDays:31,pts:115,cost:75,estSaving:300,desc:'30% off on fashion items above ₹799.'},
  {brand:'Ajio',cat:'Fashion',icon:'👔',code:'AJIO25FAB',disc:'25% OFF',expDays:42,pts:105,cost:70,estSaving:200,desc:'25% off sitewide. Min purchase ₹599.'},
  {brand:'Nykaa',cat:'Fashion',icon:'💄',code:'NYK20GLOW',disc:'20% OFF',expDays:36,pts:90,cost:60,estSaving:150,desc:'20% off on beauty and skincare products.'},
  {brand:'Udemy',cat:'Education',icon:'🎓',code:'UDEMY499',disc:'Courses at ₹499',expDays:76,pts:85,cost:60,estSaving:500,desc:'All courses for just ₹499. Limited time offer.'},
];

/** Demo accounts. Passwords are for local testing only. */
export const ADMIN = { email: 'admin@coupondrops.test', password: 'Admin@1234', firstName: 'Himanshu', lastName: 'Tatiwal', username: 'himanshu_admin', role: 'admin' };
export const DEMO = { email: 'demo@coupondrops.test', password: 'Demo@1234', firstName: 'Abc', lastName: 'xyz', username: 'abc_drops' };
export const COMMUNITY = ['priya_saves', 'rohan_deals', 'sneha_coupon', 'vikram_drops', 'anjali_saver'].map(u => ({
  email: `${u}@coupondrops.test`, password: 'Community@1234',
  firstName: u.split('_')[0][0].toUpperCase() + u.split('_')[0].slice(1), lastName: 'Demo', username: u,
}));

/** Original "Live Swap Activity" entries: [user, offered brand, wanted brand, minutes ago]. */
export const SWAP_FEED = [
  ['anjali_saver', 'Myntra', 'Nykaa', 15],
  ['vikram_drops', 'OYO', 'MakeMyTrip', 12],
  ['sneha_coupon', 'Steam', 'Spotify', 8],
  ['rohan_deals', 'Amazon', 'Swiggy', 5],
  ['priya_saves', 'Netflix', 'Zomato', 2],
];

/** Pending community uploads for the admin moderation queue. */
export const PENDING_UPLOADS = [
  { by: 'rohan_deals', brand: 'Domino\'s', cat: 'Food', icon: '🍕', code: 'DOMI60PIZ', disc: '60% OFF', expDays: 20, desc: '60% off on medium pizzas. Weekdays only.' },
  { by: 'sneha_coupon', brand: 'BookMyShow', cat: 'Other', icon: '🎬', code: 'BMS150MOV', disc: '₹150 OFF', expDays: 25, desc: '₹150 off on 2 movie tickets.' },
];

export const NEWS = [
  { kind: 'deal', tag: '🆕 New', tag_color: 'badge-green', title: 'Zomato launches FLAT 60% off for CouponDrops members', read: '2 min read', daysAgo: 1 },
  { kind: 'deal', tag: '🔥 Hot', tag_color: 'badge-gold', title: 'Netflix India just added 50 new titles. Grab the 1-month free coupon now', read: '1 min read', daysAgo: 2 },
  { kind: 'deal', tag: '💰 Deal', tag_color: 'badge-blue', title: 'Amazon Big Spring Sale starts April 1. Stock up on coupons early', read: '3 min read', daysAgo: 3 },
  { kind: 'update', tag: '📢 Update', tag_color: 'badge-blue', title: 'Swap v2.0 is live: exchange coupons with any user in real time', daysAgo: 4 },
  { kind: 'update', tag: '🛡️ Security', tag_color: 'badge-danger', title: 'We\'ve upgraded to AES-256 encryption for all wallet data', daysAgo: 7 },
  { kind: 'update', tag: '💡 Feature', tag_color: 'badge-purple', title: 'Dashboard analytics now shows category-wise spending breakdown', daysAgo: 12 },
  { kind: 'update', tag: '🎁 Reward', tag_color: 'badge-green', title: 'Earn 2x points on all uploads this weekend, April 5 to 6 only', daysAgo: 14 },
];
