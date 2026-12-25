// Every page.tsx route with the role and seeded ids to open it, plus the
// dialogs, sheets, tabs and states reached from it.
const { uid, oid, tid } = require('./lib');

const P = (role, name, url, extra = {}) => ({ role, name, url, ...extra });
const tap = (selector) => async (page) => { await page.locator(selector).first().click({ timeout: 4000 }); };
const byText = (t) => `button:has-text("${t}"), [role=tab]:has-text("${t}"), a:has-text("${t}")`;
const byLabel = (t) => `[aria-label="${t}"]`;

const pages = [
  // guest
  P('guest', 'root', '/'),
  P('guest', 'login', '/login'),
  P('guest', 'login-password-tab', '/login', { act: tap(byText('رمز')) }),
  P('guest', 'login-bad-phone', '/login', { act: async (p) => { await p.locator('input[type=tel]').first().fill('0912'); await p.locator('button:has-text("ارسال کد")').first().click(); } }),
  P('guest', 'login-otp-step', '/login', { act: async (p) => { await p.locator('input[type=tel]').first().fill('09000000055'); await p.locator('button:has-text("ارسال کد")').first().click(); await p.waitForTimeout(1500); } }),
  P('guest', 'courier-login', '/courier-login'),
  P('guest', 'dashboard-guest', '/dashboard'),
  P('guest', 'order-origin', '/order'),
  P('guest', 'order-search-overlay', '/order', { act: tap(byLabel('جستجوی مبدأ')) }),
  P('guest', 'order-search-results', '/order', { act: async (p) => { await tap(byLabel('جستجوی مبدأ'))(p); await p.locator('.bx-psearch input').first().fill('میدان آزادی'); await p.waitForTimeout(2500); } }),
  P('guest', 'register', '/register'),
  P('guest', 'payment-callback-cancelled', '/payment/callback?Authority=STAGING-NONE&Status=NOK'),
  P('guest', 'payment-callback-bad-authority', '/payment/callback?Authority=STAGING-NONE&Status=OK'),
  P('guest', 'not-found', '/no-such-page'),

  // customer
  P('customer', 'dashboard', '/dashboard'),
  P('customer', 'orders', '/customer/orders'),
  P('customer', 'order-detail-delivered', `/customer/orders/${oid(10)}`),
  P('customer', 'order-detail-cancelled', `/customer/orders/${oid(15)}`),
  P('customer', 'order-detail-missing', `/customer/orders/${oid(999)}`),
  P('customer', 'order-origin', '/order'),
  P('customer', 'order-details-no-draft', '/order/details'),
  P('customer', 'order-payment', '/order/payment'),
  P('customer', 'order-placed', '/order/placed'),
  P('customer', 'track-placed', `/order/track/${oid(1)}`),
  P('customer', 'track-matched', `/order/track/${oid(5)}`),
  P('customer', 'track-in-transit', `/order/track/${oid(8)}`),
  P('customer', 'track-chat-open', `/order/track/${oid(8)}`, { act: tap(byText('گفتگو')) }),
  P('customer', 'track-cancel-sheet', `/order/track/${oid(5)}`, { act: tap(byText('لغو')) }),
  P('customer', 'track-dispute-pending', `/order/track/${oid(7)}`),
  P('customer', 'track-delivered', `/order/track/${oid(10)}`),
  P('customer', 'track-closed', `/order/track/${oid(14)}`),
  P('customer', 'dispute', `/order/dispute/${oid(7)}`),
  P('customer', 'wallet', '/customer/wallet'),
  P('customer', 'notifications', '/customer/notifications'),
  P('customer', 'settings', '/customer/settings'),
  P('customer', 'settings-phone', '/customer/settings/phone'),
  P('customer', 'support', '/customer/support'),
  P('customer', 'support-new', '/customer/support/new'),
  P('customer', 'support-ticket-open', `/customer/support/${tid(1)}`),
  P('customer', 'support-ticket-answered', `/customer/support/${tid(2)}`),
  P('customer', 'terms', '/customer/terms'),
  P('customer', 'register', '/register'),
  P('customer-empty', 'dashboard-empty', '/dashboard'),
  P('customer-empty', 'orders-empty', '/customer/orders'),
  P('customer-empty', 'wallet-empty', '/customer/wallet'),
  P('customer-empty', 'notifications-empty', '/customer/notifications'),
  P('customer-empty', 'support-empty', '/customer/support'),

  // courier
  P('courier', 'home', '/courier'),
  P('courier', 'orders', '/courier/orders'),
  P('courier', 'order-matched', `/courier/orders/${oid(5)}`),
  P('courier', 'order-chat-open', `/courier/orders/${oid(5)}`, { act: tap(byText('گفتگو')) }),
  P('courier', 'order-cancel-sheet', `/courier/orders/${oid(5)}`, { act: tap(byText('لغو')) }),
  P('courier', 'order-delivered', `/courier/orders/${oid(10)}`),
  P('courier', 'radar', '/courier/radar'),
  P('courier', 'radar-settings-sheet', '/courier/radar', { act: tap(byLabel('تنظیمات سفارش‌یاب')) }),
  P('courier', 'history', '/courier/history'),
  P('courier', 'earnings', '/courier/earnings'),
  P('courier', 'earnings-tab2', '/courier/earnings', { act: async (p) => { await p.locator('[role=tab]').nth(1).click({ timeout: 4000 }); } }),
  P('courier', 'notifications', '/courier/notifications'),
  P('courier', 'profile', '/courier/profile'),
  P('courier', 'about', '/courier/about'),
  P('courier', 'settings', '/courier/settings'),
  P('courier', 'settings-bank', '/courier/settings/bank'),
  P('courier', 'settings-phone', '/courier/settings/phone'),
  P('courier', 'vehicles', '/courier/vehicles'),
  P('courier', 'vehicles-add-sheet', '/courier/vehicles', { act: tap(byText('افزودن')) }),
  P('courier', 'vehicle-detail', '/courier/vehicles/:vehicle'),
  P('courier', 'vehicle-edit-sheet', '/courier/vehicles/:vehicle', { act: tap(byText('ویرایش')) }),
  P('courier', 'support', '/courier/support'),
  P('courier', 'support-new', '/courier/support/new'),
  P('courier', 'support-ticket', `/courier/support/${tid(3)}`),
  P('courier', 'terms', '/courier/terms'),
  P('courier-cart', 'order-picked-up', `/courier/orders/${oid(6)}`),
  P('courier-bike', 'order-dispute-pending', `/courier/orders/${oid(7)}`),
  P('courier-bike', 'order-dispute-form', `/courier/orders/${oid(7)}/dispute`),
  P('courier-foot', 'order-in-transit', `/courier/orders/${oid(8)}`),
  P('courier-foot', 'order-deliver', `/courier/orders/${oid(8)}/deliver`),
  P('courier-pending', 'kyc-pending', '/courier/kyc/pending'),
  P('courier-pending', 'home-pending', '/courier'),
  P('courier-rejected', 'kyc-rejected', '/courier/kyc/rejected'),
  P('courier-review', 'kyc-in-person', '/courier/kyc/pending'),
  P('courier-none', 'home-no-profile', '/courier'),
  P('courier-none', 'register-kyc', '/courier/register/kyc'),
  P('courier-none', 'register-kyc-datepicker', '/courier/register/kyc', { act: tap('button:has-text("تاریخ"), button:has-text("انتخاب")') }),
  P('courier-none', 'register-documents', '/courier/register/documents'),
  P('courier-none', 'register-terms', '/courier/register/terms'),
  P('courier-minor', 'register-guardian', '/courier/register/guardian'),
  P('courier-empty', 'home-empty', '/courier'),
  P('courier-empty', 'orders-empty', '/courier/orders'),
  P('courier-empty', 'history-empty', '/courier/history'),
  P('courier-empty', 'earnings-empty', '/courier/earnings'),
  P('courier-empty', 'radar-empty', '/courier/radar'),
];

const admin = [
  ['overview', '/admin'], ['orders', '/admin/orders'], ['order-detail', `/admin/orders/${oid(8)}`],
  ['order-detail-dispute', `/admin/orders/${oid(7)}`], ['kyc', '/admin/kyc'],
  ['couriers', '/admin/couriers'], ['courier-detail', `/admin/couriers/${uid(21)}`],
  ['customers', '/admin/customers'], ['users', '/admin/users'], ['disputes', '/admin/disputes'],
  ['payments', '/admin/payments'], ['wallets', '/admin/wallets'], ['pricing', '/admin/pricing'],
  ['commissions', '/admin/commissions'], ['support', '/admin/support'], ['support-payout', `/admin/support/${tid(3)}`],
  ['support-phone-change', `/admin/support/${tid(4)}`], ['chats', '/admin/chats'], ['notifications', '/admin/notifications'],
  ['terms', '/admin/terms'], ['settings', '/admin/settings'], ['profile', '/admin/profile'],
  ['map', '/admin/map'], ['map-courier', `/admin/map/${uid(21)}`],
];
const kycDialog = async (p) => { await p.locator('[role=tabpanel] button, .kyc-row, .kyc-list button, .kyc-card').first().click({ timeout: 4000 }); await p.waitForTimeout(800); };
for (const vp of ['mobile', 'desktop']) {
  const s = vp === 'desktop' ? '-desktop' : '';
  for (const [name, url] of admin) pages.push(P('admin', name + s, url, { vp }));
  pages.push(P('admin', 'kyc-dialog' + s, '/admin/kyc', { vp, act: kycDialog }));
  pages.push(P('admin', 'kyc-reject-dialog' + s, '/admin/kyc', { vp, act: async (p) => { await kycDialog(p); await tap(byText('رد درخواست'))(p); } }));
}
pages.push(P('admin', 'menu-open', '/admin', { act: tap(byLabel('باز کردن منوی مدیریت')) }));

// Loading and error states, forced by delaying or failing the app's own API.
const stateful = [
  ['customer', 'dashboard', '/dashboard'], ['customer', 'orders', '/customer/orders'], ['customer', 'wallet', '/customer/wallet'],
  ['customer', 'track', `/order/track/${oid(8)}`], ['courier', 'home', '/courier'], ['courier', 'earnings', '/courier/earnings'],
  ['courier', 'radar', '/courier/radar'], ['admin', 'orders', '/admin/orders'], ['admin', 'overview', '/admin'],
];
for (const [role, name, url] of stateful) {
  pages.push(P(role, `state-loading-${name}`, url, { mode: 'loading' }));
  pages.push(P(role, `state-error-${name}`, url, { mode: 'error' }));
}

module.exports = pages;
