# Baseline scan (commit efb277d)

Staging run on 2026-12-23: 163 page states at 390x844 (admin also at 1440x900) plus scripted
journeys. Synthetic data, see `STAGING.md`. Screenshots are outside the repo:
`/var/tmp/barrow-shots/baseline/<role>/<name>.png`, journeys in `journey-*/`, contact sheets in
`sheets/` (admin, admin-desktop, courier, customer, guest, states).

Limits: address search could not be tested (the baseline geocoder sends the project domain, so it
was blocked, and stubbed in journeys). Routing was blocked during the page scan, so
`502 maps/direction` rows are a staging effect; it was allowed for the journeys and worked. Map
failure (#3) is not a staging effect. Timings are from software-rendered headless Chromium on a
busy host; compare only with runs made the same way. Nothing was tested on a real phone, camera,
GPS, SMS or payment gateway.

## Ranked issues

1. **Courier registration can never finish; terms can never be accepted.** `AcceptTerms` stores
   `r.RemoteAddr` ("127.0.0.1:43646") in an `inet` column: `POST /api/courier/kyc/submit` 500
   "پذیرش قوانین ثبت نشد", `POST /api/terms/accept` 500.
2. **Live courier location is public.** `GET /api/sse/orders/{id}/location` needs no login and
   streams courier id and position.
3. **Every map is blank without a working Neshan key.** Raster fallback omits `apiKey`, and the
   Neshan SDK constructor throws "Api key is not defined!" (`components/shared/Map.tsx`).
4. **Notifications, tickets and ticket messages are always empty.** `handlers/account.go` scans
   timestamps into `string`; the scan fails and `[]` is returned.
5. **Deactivated users keep working.** An existing token still gets 200 on `/api/orders`.
6. **Admin cannot reject a KYC request by clicking:** the reject button is under the detail
   overlay, which takes the pointer.
7. **Admin courier detail shows no KYC images:** URL is doubled
   (`/api/courier/media/api/courier/media/...`), 404.
8. **Opening a missing order crashes** `/customer/orders/[id]` (Invalid Jalaali year).
9. **Fake content:** four invented advertisers with `#` links; customer terms are hardcoded;
   support phone 021-91005555 is hardcoded (confirm it is real); order detail draws a grid as a
   map; unused `OtpStep.tsx` has a "(mock)" resend.
10. **Admin settings with no effect:** `max_order_distance_km` (set to 1, a 15 km order returned
    201), `max_courier_wait_min`, `max_kyc_retries`.
11. **Push notifications are stubbed:** the web app never subscribes.
12. **Duplicate payout requests:** a second request while one is open returns 201.
13. **Raw data shown to users:** ISO timestamps on order detail, "matched"/"closed" in courier
    history, broken weight units, Latin digits.
14. **Errors and loading look like empty data:** "0 orders", "no orders yet", dashes; signed-in
    users see the login modal flash while loading.
15. **Fullscreen button floats over content** on most mobile screens; PWA banner with a blank icon
    sits on every page, admin included.
16. **Guest dashboard header is unreadable:** text links squeezed into 36px icon buttons.
17. **Admin on mobile:** clipped tables; stray number badges on page titles (۱, ۲, ۱۸).
18. **Accessibility and touch:** unlabeled inputs (pricing 21, notifications 5, terms 4), 36px
    header buttons, tiny date picker chips and admin row buttons.
19. **Weight:** map and dashboard pages ship 530-600 KB of compressed JS; other pages 180-280 KB.
    `/api/auth/me` and `maps/direction` are fetched twice per load.
20. **Fresh install is incomplete:** migrations apply cleanly, but nothing creates an admin or
    pricing rules; migration 009 hardcodes two real phone numbers as admins.

Also: a courier with no profile posts location and gets 403 repeatedly; an online order can be
picked up before it is paid.

## Journeys

| Journey | Result |
| --- | --- |
| Customer order to placed (search stubbed) | Works. |
| Radar accept, online payment via stub, pick up, weight dispute, accept new price, transit, chat | Works. |
| Deliver | Works (checked on a seeded order; commission credited). |
| Cash choice, cancel placed order | Works. Wallet pay button is not offered. |
| Courier registration with fake camera | Identity, photos and video upload work; final submit fails (#1). |
| Admin KYC | Approve works; reject blocked by overlay (#6). |
| Pricing, commission save | Pricing persists; commission saved without error. |
| Settings, broadcast, publish terms | Saved; no visible effect for users (#10, #4, #9). |
| Admin cancel order | Works, with no confirmation. |
| Deactivate user | Flag set, session stays valid (#5). |
| New ticket, admin reply | Both accepted; neither side can read messages (#4). |
| Payout request and resolve, phone change resolve | Works; duplicates allowed (#12). |

### Not finished

Real address search and reverse geocoding; OTP login end to end in the browser (the script was
fixed, not rerun; password login works); guardian (minor) registration; radar settings with a free
courier; admin user delete; password change; avatar upload; vehicle edit and delete; KYC
"in-person" decision; referral redemption; push delivery.

No horizontal page overflow was detected (clipped tables scroll inside their box).

## Automated checks by page

"Under 40px" includes the two PWA banner buttons. "Ready" is navigation to settled page. Polling
intervals in code: track 12 s plus SSE, dispute 4 s, placed 5 s, radar 12-15 s, courier orders
10-15 s, admin overview 20 s, chats 8 s, open chat 2.5 s.

| Page (role/shot) | Findings | HTTP and JS errors | Unlabeled / under 40px | Ready s / JS KB | Polled in 9 s |
| --- | --- | --- | --- | --- | --- |
| guest/root | header links overlap ("سفیر"/"ورود"); fake ad | 401 /api/auth/me<br>401 /api/orders | 0 / 9 | 3.1 / 562 |  |
| guest/login |  |  | 0 / 5 | 2.9 / 180 |  |
| guest/login-password-tab |  |  | 0 / 5 | 2.9 / 180 |  |
| guest/login-bad-phone | error shown above the logo, far from the field |  | 0 / 5 | 2.9 / 180 |  |
| guest/login-otp-step | referral field sits above the code boxes and takes focus |  | 0 / 3 | 2.9 / 180 |  |
| guest/courier-login |  |  | 0 / 5 | 3.0 / 180 |  |
| guest/dashboard-guest | header links overlap; fake ad; 562 KB JS | 401 /api/auth/me<br>401 /api/orders | 0 / 5 | 3.3 / 562 |  |
| guest/order-origin | map blank (#3); pin covers the error text | 502 /api/maps/reverse | 0 / 3 | 3.2 / 530 |  |
| guest/order-search-overlay | overlay renders scrolled, header and input off screen; unlabeled input | 502 /api/maps/reverse | 1 / 5 | 7.4 / 530 |  |
| guest/order-search-results | geocoder blocked in staging (not tested) | 502 /api/maps/reverse<br>502 /api/maps/search | 1 / 6 | 3.4 / 530 |  |
| guest/register |  | 401 /api/referral<br>401 /api/auth/me | 0 / 8 | 6.3 / 241 |  |
| guest/payment-callback-cancelled |  |  | 0 / 2 | 2.9 / 181 |  |
| guest/payment-callback-bad-authority |  |  | 0 / 2 | 2.9 / 181 |  |
| guest/not-found | English default 404 | 404 /no-such-page | 0 / 2 | 2.9 / 176 |  |
| customer/dashboard | fake ad; dock covers list |  | 0 / 5 | 5.8 / 561 |  |
| customer/orders | fake ad |  | 0 / 6 | 5.4 / 232 |  |
| customer/order-detail-delivered | raw ISO timestamps; empty grid drawn as a map; Latin digits |  | 0 / 2 | 3.2 / 245 |  |
| customer/order-detail-cancelled | raw ISO timestamps; grid as map |  | 0 / 2 | 3.3 / 245 |  |
| customer/order-detail-missing | CRASH: English "Application error" (#8) | 404 /api/orders/:id<br>JS exception | 0 / 0 | 5.0 / 245 |  |
| customer/order-origin |  | 502 /api/maps/reverse | 0 / 3 | 3.3 / 530 |  |
| customer/order-details-no-draft |  | 502 /api/maps/reverse | 0 / 4 | 6.6 / 536 |  |
| customer/order-payment | lands on details with no draft: empty addresses, form usable |  | 0 / 3 | 3.3 / 197 |  |
| customer/order-placed |  |  | 0 / 2 | 3.0 / 199 |  |
| customer/track-placed | map blank (#3) | 502 /api/maps/direction | 0 / 3 | 3.4 / 531 | orders/:id |
| customer/track-matched | map blank (#3) | 502 /api/maps/direction | 0 / 4 | 6.3 / 531 | orders/:id |
| customer/track-in-transit | map blank (#3) | 502 /api/maps/direction | 0 / 3 | 3.4 / 531 | orders/:id |
| customer/track-chat-open | map blank (#3) | 502 /api/maps/direction | 1 / 5 | 7.1 / 531 |  |
| customer/track-cancel-sheet | map blank (#3) | 502 /api/maps/direction | 0 / 5 | 3.3 / 531 |  |
| customer/track-dispute-pending | map blank (#3) | 502 /api/maps/direction | 0 / 3 | 3.4 / 531 | orders/:id |
| customer/track-delivered | map blank (#3) | 502 /api/maps/direction | 0 / 3 | 3.3 / 531 | orders/:id |
| customer/track-closed | map blank (#3) | 502 /api/maps/direction | 0 / 4 | 6.5 / 531 | orders/:id |
| customer/dispute |  |  | 0 / 3 | 3.1 / 201 | orders/:id |
| customer/wallet | honest "disabled" state |  | 0 / 3 | 3.2 / 233 |  |
| customer/notifications | says none; 2+ exist (#4) |  | 0 / 6 | 3.3 / 235 |  |
| customer/settings | no way to edit name |  | 1 / 2 | 5.4 / 248 |  |
| customer/settings-phone |  |  | 2 / 3 | 3.3 / 238 |  |
| customer/support | says no tickets; 2 exist (#4); hardcoded phone number |  | 0 / 3 | 3.2 / 241 |  |
| customer/support-new |  |  | 3 / 3 | 3.2 / 241 |  |
| customer/support-ticket-open | 0 messages; has messages (#4); no subject or status |  | 1 / 3 | 3.3 / 240 |  |
| customer/support-ticket-answered | admin reply invisible (#4) |  | 1 / 3 | 3.2 / 240 |  |
| customer/terms | hardcoded text and date; accept fails 500 (#1) |  | 0 / 3 | 3.3 / 235 |  |
| customer/register |  |  | 1 / 4 | 3.2 / 241 |  |
| customer-empty/dashboard-empty |  |  | 0 / 3 | 5.3 / 561 |  |
| customer-empty/orders-empty |  |  | 0 / 6 | 3.2 / 232 |  |
| customer-empty/wallet-empty |  |  | 0 / 3 | 3.1 / 233 |  |
| customer-empty/notifications-empty |  |  | 0 / 6 | 3.2 / 235 |  |
| customer-empty/support-empty |  |  | 0 / 3 | 3.2 / 241 |  |
| courier/home | fake ad |  | 0 / 4 | 5.3 / 238 |  |
| courier/orders |  |  | 0 / 3 | 5.1 / 245 | orders/available |
| courier/order-matched | map blank (#3); fullscreen button covers footer button | 502 /api/maps/direction | 0 / 8 | 6.3 / 545 | courier/orders, orders/:id |
| courier/order-chat-open | map blank (#3) | 502 /api/maps/direction | 1 / 9 | 6.2 / 545 |  |
| courier/order-cancel-sheet | map blank (#3) | 502 /api/maps/direction | 0 / 9 | 5.8 / 545 |  |
| courier/order-delivered | map blank (#3) | 502 /api/maps/direction | 0 / 6 | 5.5 / 545 | orders/:id |
| courier/radar | map blank (#3) |  | 0 / 5 | 6.2 / 548 |  |
| courier/radar-settings-sheet | not reachable while an order is active |  | 0 / 5 | 6.1 / 548 |  |
| courier/history | raw "matched"/"closed"; broken units; Latin digits |  | 0 / 3 | 5.2 / 238 |  |
| courier/earnings |  |  | 0 / 8 | 5.6 / 243 |  |
| courier/earnings-tab2 |  |  | 0 / 8 | 5.3 / 243 |  |
| courier/notifications | empty list (#4) |  | 0 / 6 | 5.2 / 252 |  |
| courier/profile |  |  | 0 / 3 | 5.1 / 261 |  |
| courier/about | two lines of text only |  | 0 / 3 | 5.1 / 250 |  |
| courier/settings | header shows "0900...0021" and avatar "0" |  | 1 / 3 | 5.5 / 273 |  |
| courier/settings-bank |  |  | 2 / 3 | 5.1 / 255 |  |
| courier/settings-phone |  |  | 2 / 3 | 5.5 / 255 |  |
| courier/vehicles |  |  | 0 / 3 | 5.3 / 245 |  |
| courier/vehicles-add-sheet |  |  | 0 / 4 | 5.6 / 245 |  |
| courier/vehicle-detail |  |  | 0 / 6 | 6.0 / 251 | courier/orders |
| courier/vehicle-edit-sheet |  |  | 0 / 7 | 3.4 / 251 |  |
| courier/support |  |  | 0 / 3 | 3.4 / 256 |  |
| courier/support-new |  |  | 3 / 3 | 3.4 / 244 |  |
| courier/support-ticket | 0 messages (#4) |  | 1 / 3 | 3.3 / 246 |  |
| courier/terms |  |  | 0 / 3 | 4.9 / 253 |  |
| courier-cart/order-picked-up | map blank (#3) | 502 /api/maps/direction | 0 / 8 | 5.3 / 545 | courier/orders, orders/:id |
| courier-bike/order-dispute-pending | map blank (#3) | 502 /api/maps/direction | 0 / 8 | 6.0 / 545 | orders/:id |
| courier-bike/order-dispute-form |  |  | 0 / 3 | 3.2 / 198 |  |
| courier-foot/order-in-transit | map blank (#3) | 502 /api/maps/direction | 0 / 8 | 6.1 / 545 | courier/orders, orders/:id |
| courier-foot/order-deliver |  |  | 0 / 3 | 3.3 / 199 |  |
| courier-pending/kyc-pending |  |  | 0 / 3 | 3.2 / 196 |  |
| courier-pending/home-pending |  |  | 0 / 3 | 3.3 / 238 |  |
| courier-rejected/kyc-rejected |  |  | 0 / 3 | 3.1 / 195 |  |
| courier-review/kyc-in-person |  |  | 0 / 3 | 3.2 / 196 |  |
| courier-none/home-no-profile | posts location and gets 403 | 403 POST /api/courier/location<br>404 /api/courier/profile | 0 / 3 | 5.6 / 247 |  |
| courier-none/register-kyc |  | 404 /api/courier/profile<br>403 POST /api/courier/location | 0 / 3 | 3.1 / 202 |  |
| courier-none/register-kyc-datepicker | 92 targets under 40px (day/year chips) | 404 /api/courier/profile<br>403 POST /api/courier/location | 0 / 92 | 3.2 / 202 |  |
| courier-none/register-documents |  | 403 POST /api/courier/location<br>404 /api/courier/profile | 0 / 3 | 7.4 / 218 | courier/orders |
| courier-none/register-terms | submit fails 500 (#1) | 403 POST /api/courier/location | 0 / 3 | 4.8 / 213 | courier/orders |
| courier-minor/register-guardian |  |  | 0 / 3 | 6.5 / 215 | courier/orders |
| courier-empty/home-empty |  |  | 0 / 3 | 3.3 / 238 |  |
| courier-empty/orders-empty |  |  | 0 / 6 | 3.3 / 245 | orders/available |
| courier-empty/history-empty |  |  | 0 / 3 | 3.2 / 238 |  |
| courier-empty/earnings-empty |  |  | 0 / 8 | 3.3 / 243 |  |
| courier-empty/radar-empty |  |  | 0 / 4 | 6.4 / 548 |  |
| admin/overview | revenue counts unpaid orders |  | 1 / 4 | 5.3 / 265 |  |
| admin/orders | table clipped on mobile |  | 4 / 4 | 4.2 / 265 |  |
| admin/order-detail |  |  | 1 / 4 | 5.1 / 273 |  |
| admin/order-detail-dispute |  |  | 1 / 4 | 5.1 / 273 |  |
| admin/kyc |  |  | 1 / 8 | 5.4 / 265 |  |
| admin/couriers | table clipped on mobile |  | 4 / 13 | 4.5 / 265 |  |
| admin/courier-detail | all KYC images broken (#7) | 404 media-doubled/:id/national_front.png<br>404 media-doubled/:id/selfie.png<br>404 media-doubled/:id/vehicle.png | 1 / 5 | 5.4 / 271 |  |
| admin/customers | table clipped; lists the admin as customer |  | 2 / 4 | 3.3 / 265 |  |
| admin/users | 36 targets under 40px; join date empty |  | 1 / 36 | 5.0 / 272 |  |
| admin/disputes | view only |  | 1 / 4 | 5.5 / 265 |  |
| admin/payments |  |  | 1 / 4 | 4.7 / 265 |  |
| admin/wallets |  |  | 1 / 13 | 3.3 / 265 |  |
| admin/pricing | 21 unlabeled inputs |  | 21 / 8 | 5.5 / 265 |  |
| admin/commissions |  |  | 4 / 5 | 5.4 / 265 |  |
| admin/support |  |  | 1 / 8 | 5.3 / 265 |  |
| admin/support-payout |  |  | 2 / 5 | 5.2 / 272 |  |
| admin/support-phone-change |  |  | 2 / 5 | 5.7 / 272 |  |
| admin/chats | view only |  | 1 / 4 | 4.9 / 265 | admin/chats |
| admin/notifications | push never subscribed (#11) |  | 5 / 5 | 5.3 / 272 |  |
| admin/terms |  |  | 4 / 5 | 5.0 / 272 |  |
| admin/settings | three settings do nothing (#10) |  | 1 / 12 | 5.3 / 270 |  |
| admin/profile |  |  | 1 / 4 | 5.3 / 267 |  |
| admin/map |  |  | 1 / 5 | 6.6 / 591 | admin/live-locations |
| admin/map-courier |  |  | 1 / 5 | 5.3 / 595 |  |
| admin/kyc-dialog |  |  | 1 / 12 | 5.5 / 265 |  |
| admin/kyc-reject-dialog | confirm button under the detail overlay (#6) | screenshot/page timeout | 2 / 14 | 5.6 / - |  |
| admin/menu-open | menu toggle not clickable within 4 s |  | 1 / 4 | 5.0 / 265 |  |
| admin/overview-desktop | revenue counts unpaid orders |  | 1 / 3 | 5.8 / 272 |  |
| admin/orders-desktop | table clipped on mobile |  | 4 / 3 | 4.8 / 272 |  |
| admin/order-detail-desktop |  |  | 1 / 3 | 5.1 / 280 |  |
| admin/order-detail-dispute-desktop |  |  | 1 / 3 | 4.6 / 280 |  |
| admin/kyc-desktop |  |  | 1 / 7 | 6.0 / 272 |  |
| admin/couriers-desktop | table clipped on mobile |  | 4 / 12 | 5.5 / 272 |  |
| admin/courier-detail-desktop | all KYC images broken (#7) | 404 media-doubled/:id/national_front.png<br>404 media-doubled/:id/selfie.png<br>404 media-doubled/:id/vehicle.png | 1 / 4 | 4.6 / 278 |  |
| admin/customers-desktop | table clipped; lists the admin as customer |  | 2 / 3 | 4.6 / 272 |  |
| admin/users-desktop | 36 targets under 40px; join date empty |  | 1 / 35 | 5.1 / 280 |  |
| admin/disputes-desktop | view only |  | 1 / 3 | 5.1 / 272 |  |
| admin/payments-desktop |  |  | 1 / 3 | 5.0 / 272 |  |
| admin/wallets-desktop |  |  | 1 / 12 | 3.3 / 272 |  |
| admin/pricing-desktop | 21 unlabeled inputs |  | 21 / 7 | 5.3 / 272 |  |
| admin/commissions-desktop |  |  | 4 / 4 | 5.5 / 272 |  |
| admin/support-desktop |  |  | 1 / 7 | 5.4 / 272 |  |
| admin/support-payout-desktop |  |  | 2 / 4 | 5.3 / 279 |  |
| admin/support-phone-change-desktop |  |  | 2 / 4 | 5.6 / 279 |  |
| admin/chats-desktop | view only |  | 1 / 3 | 5.2 / 272 | admin/chats |
| admin/notifications-desktop | push never subscribed (#11) |  | 5 / 4 | 5.3 / 272 |  |
| admin/terms-desktop |  |  | 4 / 4 | 5.1 / 280 |  |
| admin/settings-desktop | three settings do nothing (#10) |  | 1 / 11 | 4.9 / 277 |  |
| admin/profile-desktop |  |  | 1 / 3 | 5.0 / 274 |  |
| admin/map-desktop |  |  | 1 / 4 | 7.3 / 598 | admin/live-locations |
| admin/map-courier-desktop |  |  | 1 / 4 | 7.1 / 602 | admin/live-locations |
| admin/kyc-dialog-desktop |  | screenshot/page timeout | 1 / 11 | 6.2 / - |  |
| admin/kyc-reject-dialog-desktop | confirm button under the detail overlay (#6) | screenshot/page timeout | 0 / 0 | - / - |  |
| customer/state-loading-dashboard | login modal flashes over a signed-in user |  | 0 / 7 | 1.9 / 561 |  |
| customer/state-error-dashboard |  |  | 0 / 3 | 7.6 / 561 |  |
| customer/state-loading-orders | loading shown as "0 orders" |  | 0 / 6 | 1.8 / 232 |  |
| customer/state-error-orders | API 500 shown as "0 orders" |  | 0 / 6 | 5.5 / 232 |  |
| customer/state-loading-wallet |  |  | 0 / 3 | 1.7 / 233 |  |
| customer/state-error-wallet |  |  | 0 / 3 | 5.4 / 233 |  |
| customer/state-loading-track | plain text only |  | 0 / 2 | 1.7 / 206 |  |
| customer/state-error-track | empty skeleton, no error message |  | 0 / 3 | 5.4 / 531 |  |
| courier/state-loading-home |  |  | 0 / 3 | 1.6 / 238 |  |
| courier/state-error-home | API 500 shown as "no orders yet" |  | 0 / 3 | 5.3 / 238 |  |
| courier/state-loading-earnings |  |  | 0 / 8 | 1.9 / 243 |  |
| courier/state-error-earnings |  |  | 0 / 8 | 5.5 / 243 |  |
| courier/state-loading-radar |  |  | 0 / 3 | 1.8 / 548 |  |
| courier/state-error-radar |  |  | 0 / 4 | 5.5 / 548 |  |
| admin/state-loading-orders |  |  | 4 / 4 | 1.8 / 265 |  |
| admin/state-error-orders |  |  | 4 / 4 | 6.9 / 265 |  |
| admin/state-loading-overview |  |  | 1 / 4 | 1.8 / 265 |  |
| admin/state-error-overview |  |  | 1 / 4 | 7.1 / 265 |  |
