# API changes the pages must support

- `POST /api/orders/{id}/status` `{status, cashCollected?}`. Delivered success: `{status:"delivered", cashCollected:int}`. Unpaid: 409 `{error, code:"payment_required", amountDue}`; the assigned courier then confirms cash received by resending with `cashCollected:true`.
- Order JSON adds `amountDue`, `paidAmount?`, `cashCollected?`. Show the amount due after a weight dispute raises an already paid price.
- `GET /api/orders/pricing` adds `maxDistanceKm` (0 = no limit). Create may return 400 `{code:"distance_too_far", maxDistanceKm}`. Show the limit before the user submits.
- Available orders: only the courier's active tier, empty if unapproved, no `recipientPhone`. Accept may return 409 `tier_mismatch`.
- KYC submit ignores `otpVerified`. Codes: `guardian_otp_required` (request the OTP again), `birth_date_required`, `kyc_retry_limit`. The `guardian_consent` OTP needs a courier session and a phone different from the courier's.
- Tickets: users create only `support` or `phone_change`, at most 10 open. Messages: 404 not owner, 409 closed, 400 empty or over 2000 characters. A second open payout request returns 409. Admin: new kind `refund` needs a label and a resolve button.
- Location SSE: 401/403/429, or 204 when the order is finished. On `{"event":"end"}` close the EventSource.
- Push: `GET /api/push/key` gives `{enabled, publicKey}`; `POST /api/push/subscribe` `{endpoint,p256dh,auth}`; `DELETE` with `{endpoint}` on logout. Payload `{title,body,url,tag?}`. The service worker does not handle push yet.
- ZarinPal verify may return `{status:"cancelled", message, orderId}`.
- Admin settings save: 400 `{error, field}`.
- Customer wallet: paying and topping up are both disabled. Show this honestly. Courier earnings and payouts stay active.

## Added after the API review
- Wallet top-up returns 503 `wallet_disabled`. Remove every top-up entry point and any copy that promotes it.
- Admin KYC approval may return 409 `guardian_consent_required` or `underage`. Explain it and keep the reviewer on the page.
- Order detail returns 403 for couriers who are not approved or not on the order's tier. Show a friendly page, not a crash.
- KYC submit returns 400 for a guardian letter URL that was not uploaded by this courier.
- Payout and refund tickets can be resolved only once.
- Logout must remove this device's push subscription.

## Unconfirmed online payments
An online payment whose gateway answer was lost is "unknown" until the gateway says yes or no. It is re-checked on the next payment or delivery action and in the background.
- `POST /api/orders/{id}/status` (delivered), `POST /api/orders/{id}/payment` and `POST /api/payments/zarinpal/request` may return 409 `{error, code:"payment_check_pending"}`. Show `error` and let the person retry. Do not offer cash or a new payment. After 15 minutes cash is accepted and an admin ticket is opened.
- Delivery may return 409 `{error, code:"paid_online"}`: the re-check found the order paid. Tell the courier to take no cash, reload the order, and submit without `cashCollected`.
- ZarinPal verify may return `{status:"error", code:"payment_check_pending", message, orderId}`. Show it as waiting, not failed, with no "pay again" button.
- ZarinPal verify `{status:"cancelled"}` can also mean the money arrived but was not needed; `message` says a refund is queued.
- Admin: ticket kind `payment_check` (payload `orderId?, orderNumber?, amount, authority`) needs a label. It has no resolve action: check the gateway panel and close it through status. The subject gains the result if the gateway answers later.

## Rate limits and referral check
- `GET /api/maps/search|reverse` share 600 requests a minute per client address, `direction` has 600 of its own. 429 `{error}` with `Retry-After`.
- `GET /api/referral/check` ignores `phone` and returns only `{locked:false, valid, canApply}`, where both are true for an empty or existing code. `newUser` is gone. The login note must not say anything about the number (new, already referred). A code that cannot apply (own code, already referred) is ignored at sign-in. 600 requests per 10 minutes per address.
- ID documents, avatars and order photos are served `Cache-Control: private, no-store`.

## Sign-in limits
Carriers put many subscribers behind one address, so per-phone limits are strict and per-address limits wide.
- Code request: 3 an hour per phone, 300 an hour per address. Code check: 5 guesses a code, 600 per 15 minutes per address. Password login: 8 per 15 minutes per phone, 300 per 15 minutes per address.
- All code messages together are capped at `OTP_HOURLY_CAP` an hour (API environment variable, default 500). Over it, `POST /api/otp/request` returns 503 `{error, code:"sms_busy"}` with `Retry-After`. Show `error` and keep password login reachable. The API logs `SMS HOURLY CAP REACHED`.
- `POST /api/auth/password-login`: unknown number, no password and wrong password all return the same 401 `error`, which suggests SMS sign-in. A disabled account returns 403 only after a correct password. Do not branch on the text.

## Admin additions
All admin calls go through the existing web proxy `/api/admin/...`, which keeps the query string.

### Lists: paging, sorting, filters
Every parameter is optional. Without them a list behaves as before (same cap, same order). Every list answers `{items, total, page, pageSize}`; `total` counts all rows matching the filters. (`kyc` also keeps `pendingCount`, and ignores an unknown `status` as before.)
- `page` from 1, `pageSize` 1 to 200. Sending `page` without `pageSize` means 25. Without both, `pageSize` is the old cap.
- `sort` (column below), `order=asc|desc` (default `desc`).
- `q` search text. `from`, `to`: `YYYY-MM-DD`, Tehran days, both inclusive.
- A bad `page`, `pageSize`, `sort`, `order`, `from` or `to` returns 400 `{error, field}`. An unknown filter value returns no rows.

| GET | filters besides `q`, `from`, `to` | `sort` (first is default) |
|---|---|---|
| `/api/admin/orders` | `status`=active, done, cancelled or an order status; `tier`; `courier=none` | createdAt, orderNumber, price, status |
| `/api/admin/couriers` | `status`=KYC status; `tier`; `online`=online or offline | createdAt, name, rating, totalTrips, earnings |
| `/api/admin/customers` | none | createdAt, name, orderCount, spent |
| `/api/admin/users` | `role`; `status`=active or inactive | createdAt, name, role |
| `/api/admin/payments` | `status`; `method`=online or cash; `check=pending` | createdAt, amount, status |
| `/api/admin/wallets` | none | balance, createdAt, name, txnCount |
| `/api/admin/wallets/{userId}` | `type` | createdAt, amount |
| `/api/admin/tickets` | `status`=open, answered, closed (or all); `kind` | updatedAt, createdAt, status |
| `/api/admin/chats` | `status` as for orders (date = last message) | lastAt, messageCount |
| `/api/admin/disputes` | `status`=pending, accepted or rejected; `tier` | createdAt, revisedPrice, status |
| `/api/admin/notifications` | `category`; `audience` | sentAt, title |
| `/api/admin/kyc` | `status`=KYC status; `tier` | updatedAt, name |

`q` matches: orders, number and both names and phones; couriers, customers, users, wallets and kyc, name and phone; payments, reference, order number, customer name and phone; wallet transactions, description and reference; tickets, subject, user name and phone; chats and disputes, order number and names; notifications, title and message.
Payment items add `checking: bool` (gateway result still unknown).

### Order detail `GET /api/admin/orders/{id}`
The existing fields plus:
```
commissionAmount: int|null, courierPayout: int|null   (null until delivered)
paidAmount: int|null, cashCollected: int|null, amountDue: int
payments: [{id, authority, refId: string|null, amount: int, status: "pending"|"verified"|"failed"|"cancelled",
  state: "pending"|"verified"|"failed"|"cancelled"|"checking"|"check_exhausted"|"captured_extra",
  createdAt, verifiedAt: time|null, unknownSince: time|null, checkAttempts: int, nextCheckAt: time|null}]   (newest first)
```
`checking`: waiting for the gateway. `check_exhausted`: automatic checks gave up, look in the gateway panel. `captured_extra`: money taken but not applied, see the refund ticket.

### `GET /api/admin/overview`
The existing fields plus `ordersWithoutCourier: int` (status placed, no courier), `paymentsUnderCheck: int`, `openTicketsByKind: {support, phone_change, payout, refund, payment_check}` (every ticket not closed; all keys always present). `pendingKyc` and `openDisputes` are live counts.

### `GET /api/admin/live-locations`
Array of `{courierId, orderNumber, lat, lng, recordedAt, name, tier, isOnline: bool, lastSeenAt: time|null}`. `isOnline` is the server's presence rule (switched on and seen in the last 2 minutes); do not compute it in the page.

### Support contact
- Settings keys `support_phone` and `support_hours` in `GET/PUT /api/admin/settings`. Both may be `""`. Phone: digits (Persian accepted, spaces and hyphens removed), 11 digits starting with 0, or a 4 or 5 digit short number. Hours: up to 100 characters of plain text. Invalid: 400 `{error, field}`.
- Public `GET /api/support` (web and API) returns `{phone, hours}`. Both start as `""`: hide the phone or the hours when empty. Remove the hard-coded 021-91005555.

### Terms
Public `GET /api/terms?role=customer|courier` returns `{id, role, version, content, isPublished, publishedAt, createdAt}` for the newest published version, or 404 `{error}` when there is none (show that honestly, no built-in text). `content` is plain text with line breaks. `createdBy` is no longer sent here. Accept with `POST /api/terms {versionId: id}` on the web.

## User additions

### Notifications (web and API, signed in, own rows only)
- Items are `{id, category, title, message, createdAt, isRead, orderId: string|null, ticketId: string|null, url: string|null}`. Rows made before this change, and broadcasts, have no link. `url` is the in-app path the push message opens (`/order/track/{id}`, `/courier/orders/{id}`, `/customer/support/{ticketId}`, `/courier/support/{ticketId}`, `/courier` for KYC): navigate to it, do not build your own. KYC notices have only `url`.
- `GET /api/notifications` without parameters is unchanged: a bare array of the newest 50. With `page` and/or `pageSize` (1 to 200, default 25) it returns `{items, total, unread, page, pageSize}`; bad values give 400 `{error, field}`.
- `GET /api/notifications/unread` returns `{unread: int}`.
- `POST /api/notifications/{id}/read` returns `{ok:true, unread}`; 404 if it is not yours.
- `POST /api/notifications/read-all` returns `{updated: int, unread: 0}`.
- Chat messages are push only (no list entry); the push opens the order.
- A ticket owner is notified when an admin replies, closes the ticket or resolves it.

### Terms
- `GET /api/terms?role=` with a session also returns `accepted: bool`, `acceptedAt: time|null` (of this version) and `acceptedVersion: string|null` (the newest version of that role this user ever accepted). Guests get none of the three.
- `GET /api/auth/me` adds `termsPending: bool`: a version is published for the account's role (customer or courier) and it has not been accepted. Nothing is blocked. A courier with `termsPending` and a non-null `acceptedVersion` must accept a newer version.
- Accept with `POST /api/terms/accept {versionId}` or `POST /api/terms {versionId}` on the web.

### Sign-in redirect
A guest sent to `/login` or `/courier-login` gets `?next=<path and query>`.

## Ordering additions

### `POST /api/orders`
Two optional body fields. Without them nothing changes.
- `expectedPrice: int`: the price the customer saw. If the server's price differs, nothing is created: 409 `{error, code:"price_changed", price:int}`. Show the new `price` and send it as `expectedPrice` once the customer agrees.
- `requestId: string` (8 to 64 of `A-Z a-z 0-9 _ -`, for example `crypto.randomUUID()`): names one attempt. Sending it again returns the order it already created, with 200 instead of 201, whatever the price is now. Keep it while resending the same form (timeout, offline, sign-in); make a new one when the form changes. A bad value gives 400 `{error, field:"requestId"}`.

### Time limit for finding a courier
The sender's `POST /api/orders` response, `GET /api/orders` and `GET /api/orders/{id}` add, only while the order will be cancelled if no courier takes it:
- `searchWaitMinutes: int`, the admin setting `max_courier_wait_min`
- `searchExpiresAt: time`, when it runs out (the cancellation follows within about a minute)

Both are absent when the limit is off, the order is no longer `placed`, is paid or has a payment still being confirmed, or was made before the limit was switched on.

## Registration state, deleted accounts, orders by courier

**Unfinished registration.** A courier profile exists from the identity step on,
with `kycStatus: "pending"` (unchanged, for old clients). Migration 024 adds
`courier_profiles.submitted_at`, set by `POST` submit. New fields:

- `submitted` (bool) and `submittedAt` on `GET /api/admin/couriers` items, on the
  courier detail and on KYC queue items; `submitted` also on the courier's own
  profile. `submitted: false` means registration is not finished: show it as such
  and send the courier back to registration, not to the waiting page.
- `status=pending` on the courier list and the KYC queue now means waiting for
  review only. `status=incomplete` lists unfinished registrations. The KYC queue
  without a status (or with an unknown one) leaves unfinished ones out; the
  courier list without a status includes them.
- `pendingKyc` (overview) and `pendingCount` (KYC queue) count submitted ones
  only. The overview adds `incompleteRegistrations`.
- A decision (any of the three) on an unsubmitted profile is refused with
  409 `{"code":"not_submitted"}`. Submit with a required document missing is
  refused with 400, as before.
- Courier detail adds `nationalIdBackUrl`, `birthCertPhotoUrl`,
  `livenessVideoUrl`, `registrationComplete`. A document not yet uploaded is `""`
  (the placeholder `draft` is no longer sent there).
- Backfill: decided profiles, and pending ones with every required document,
  count as submitted. Rows inserted without the column (older API, seeds) get
  `submitted_at = now()`.

**Deleted and non-customer accounts.** `GET /api/admin/customers` lists role
`customer` only (no admins, no couriers). It, `/users` and `/couriers` leave
soft-deleted accounts out; `deleted=include` brings them back. The KYC queue and
the overview's `newCustomers`, `totalCouriers`, `onlineCouriers`, `pendingKyc`
and new-user activity always leave them out.

**Orders by courier.** `GET /api/admin/orders?courierId=<uuid>` filters by
courier, with the usual paging, sorting, `status` and dates. A value that is not
a UUID is 400 `{"field":"courierId"}`.

## Weight dispute and ticket kind
- Accepting a corrected weight returns the order to where it was: `matched`,
  `picked_up` or `in_transit`. A dispute raised before pickup comes back as
  `matched`: the courier still confirms the pickup (`status: picked_up`).
  Rejecting cancels the order. While pending, the courier cannot move the order.
  Only one dispute per order: hide the report button when `order.dispute` exists.
- `GET /api/tickets` items add `kind`: `support`, `phone_change`, `payout`,
  `refund` or `payment_check`. An open payout request is a `payout` item whose
  `status` is not `closed`.

## Live order: which values are real

`GET /api/orders/{id}` for the sender and for the assigned courier.

| Value | Field | Notes |
| --- | --- | --- |
| Courier name, phone, photo, tier | `courier.name/phone/photo/tier` | once assigned; no `photo` when none was uploaded |
| Vehicle | `courier.vehicle {title, color?}` (new) | the courier's active vehicle of the order's tier, only from `matched` to `in_transit`. No plate or model is stored |
| Completed trips | `courier.completedTrips` (new) | counted from delivered orders; 0 is real |
| Rating | `courier.rating` | **nothing in the app ever writes it**, so it is absent on live data (only the staging seed has one). Hide when absent; do not show a default |
| Sender, recipient | `sender {name, phone, photo?}`, `recipient {name, phone}` | |
| Distance pickup to destination | `walkingDistanceM` | walking route |
| Route time | `walkingDurationSec` (new) | routing provider's time **on foot** for pickup to destination, absent on older orders. Not a live arrival time, and wrong for `two_wheel` and `four_wheel`: show only for `on_foot` (and `hand_cart` as approximate) |
| Courier distance to pickup | `pickupDistanceM` on `GET /api/orders/available` only | **straight line**, absent without a courier position |
| Courier distance to destination, minutes left, arrival time | none | not returned. `GET /api/maps/direction` gives `distanceMeters` and `durationSec` (on foot) between any two points; the courier position comes from the location SSE |
| Delivery code | none | **no delivery code exists** (not generated, stored or checked). Do not show one |
| Times | `createdAt`, `matchedAt`, `pickedUpAt`, `deliveredAt`, `cancelledAt` | absent until the step happens. No estimated times |
| Payment | `paymentMethod`, `paymentStatus`, `paidBy`, `amountDue`, `paidAmount?`, `cashCollected?`, `finalPrice?` | |
| Search deadline | `searchExpiresAt`, `searchWaitMinutes` | sender only, see the time limit above |

## Courier earnings
`GET /api/courier/stats` adds `weekDays`: always seven items, Saturday first, of
the current Tehran week: `{date: "YYYY-MM-DD", trips, earnings}` (future days are
0). Existing: `walletBalance` (available for payout, from the wallet ledger; can
be negative after cash trips, the commission owed), `todayEarnings`,
`todayTrips`, `weekEarnings`, `weekTrips`, `trips` (last 40). `earnings` is the
courier's share of each delivered order, cash trips included, so it is not the
same as the change in `walletBalance`. `avgRating` is 0 on live data (see
rating above): do not show it when 0.

## Dispatch

Design: `DISPATCH.md`. Migration 027. The mode is `dispatch_config.mode`:
`off` (default), `shadow`, `on`. It has no screen; change it with SQL. It is read
on every tick (2 s). Only in `on` does anything below differ from before.

### Courier
`GET /api/courier/offer` -> `{mode, offer: null}` or `{mode:"on", offer: {id,
order, etaSec, etaSource: "road"|"estimate", distanceM, onMyWay, offeredAt,
expiresAt, remainingMs, totalMs}}`. `order` is a radar order (`pickupDistanceM`
= `distanceM`, `destMatchM` when a preferred destination is set), never with the
recipient's phone. Count down from `remainingMs`.

`POST /api/courier/offers/{id}/accept` -> 200 `{status:"matched", orderId}`,
also when repeated. 409 `{error, code}`: `offer_expired`, `offer_cancelled`,
`courier_busy`, `tier_mismatch`. 403 `kyc_not_approved`. 404 unknown or someone
else's offer. An answer is taken up to 2 s after `expiresAt`.

`POST /api/courier/offers/{id}/decline` -> 200 `{status:"declined"}`, also when
repeated, expired or cancelled. 409 `offer_accepted` if it was already accepted.
404 as above.

### Changes to existing calls (mode `on`)
- `GET /api/orders/available`: orders still searching are not listed (admins
  see all).
- `POST /api/orders/{id}/accept`: 409 `{error, code:"offered_to_other"}` while
  the order is searching, unless the pending offer is the caller's, which then
  counts as accepting it.
- Sender's `POST /api/orders`, `GET /api/orders`, `GET /api/orders/{id}` add
  `dispatch: {phase:"searching"|"open", offered: bool}` while `placed`.
- Assigned courier, `POST /api/orders/{id}/status` `{status:"cancelled"}` while
  `matched`: 200 `{status:"placed", released:true}`. The order searches again,
  `searchExpiresAt` restarts, payment stays as it was (a gateway payment still
  in flight is voided, one with a lost answer is left to the check). The new
  courier does not see the earlier chat. After pickup cancel works as before.

Push for an offer: title `یک بار برای شما`, body fare, distance and vehicle, URL
`/courier`, tag `offer-<id>`, TTL = offer time. It is not in the notifications
list.

### Admin
`GET /api/admin/dispatch/metrics?hours=24` (1..2160) -> `{hours, mode, offers:
{status: n}, answerSeconds, promisedEtaSeconds, actualEtaSeconds (each {count,
median, p90}, null when empty), opened: {no_courier|max_rounds|timeout|
mode_changed: n}, waitingWithoutCourier, cancelledWithoutCourier,
onlineCouriers, oldPositions, ticks: {ticks, failed, conflicts, medianMs,
p90Ms, maxMs}}`. `ticks` counts this API process since it started.
