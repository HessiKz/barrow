# Page work for design v2

Read in this order: BRIEF.md, DESIGN.md, COMPONENTS.md, API-CONTRACT.md, STAGING.md. Then open the mockup PNGs of your group in `v2/screens/` and read their markup in `v2/src/screens.js`.

The functions of these pages already exist and mostly work. **Your job is to put them into the finished design without losing any of them**, and to close the open items below.

## Rules
- Match the mockup: layout, sizes, spacing, wording style, which icon, which paint of the vehicle. For screens without a mockup, use the table at the end of DESIGN.md. Do not design.
- Edit only files of your group. Shared components, `src/styles`, `src/lib/http` and the API are read-only: ask in your report. Before you build something that looks shared, check COMPONENTS.md.
- Page CSS in a colocated `*.module.css`, tokens only. No inline styles except dynamic values. No old `bx-*` classes and no lucide.
- Show a value only if the API returns it. Never invent arrival times, counts or codes.
- Every page has loading, empty, error with retry, offline, not found and forbidden states. Every API code that can reach the page has a Persian message and a next step.
- Double submission is impossible. Polling only while visible.
- 360px wide without sideways scroll, 44px targets, labels, focus, safe areas. The dock never covers content: scroll to the real bottom and check.
- Motion as in DESIGN.md through the shared parts. Reduced motion works.

## Checking
- Staging: http://localhost:13000 (dev server, never stop it). It restarts itself when it nears its memory limit; on "connection reset" wait for `/login`, then rerun only that test. First visit to a page compiles for tens of seconds.
- Browser runs go through `scripts/staging/heavy.sh`, split into independent parts of about a minute. One job queued at a time.
- Screenshots at 390 and 360 into `/var/tmp/barrow-shots/v2/<group>/`, with no `.ui-skeleton` left and the map painted. Open every one next to its mockup and fix the differences. At least two rounds.
- Click every control and assert the result in `apps/web/e2e/pages/<group>.spec.ts`. Create your own orders and tickets; never delete seeded users.
- Typecheck before each commit. Commit by explicit path, in small steps.

## Report (under 500 words)
Each page: matches the mockup or what differs. Each numbered item: fixed, not fixed or not checked. What you ran and its result. Only screenshot files that exist.

---
## Group A: ordering
Files: `(customer)/dashboard`, `(customer)/order/{page,details,placed,payment}`, `(customer)/order/_lib`, `components/order/PartyCard`, `components/shared/AddressSearch`, `components/geo/LocationProvider`, `e2e/pages/customer-order.spec.ts`. Mockups 01, 02, 05, 06, 07, 08, 24.
1. Home with a live order shows that order in the sky; without one it asks the question. The guest home also has the courier sign-in link. More than one live order: say how many and link to the list.
2. A tap on home works before the page is interactive.
3. Signing out clears saved addresses and the draft.
4. The location question must not block sign-in or registration pages.
5. Price changed between quote and submit: no order is created, the new price is shown and asked again.
6. Lost reply and retry leaves exactly one order (`requestId`); a double tap makes one order; "order again" makes a new one.
7. The wait limit is shown only when the API gives one, and the page says "cancelled" only when the server says so.
8. Too far, no service, no price for a vehicle, location denied, search with no result.

## Group B: following an order
Files: `(customer)/order/{track,dispute}`, `(customer)/customer/orders`, `payment`, `components/order/{OrderChat,OrderCancelButton,SenderPayment}`, `e2e/pages/customer-track.spec.ts`. Mockups 09, 10, 11, 12, 20, 24.
1. The chat is 2px wider than the screen at 390, seen from the courier side. Check from both sides.
2. Live position moves on the map without reload; lost connection is shown calmly and recovers.
3. Weight dispute: accept and reject, with the old and new price.
4. Online payment: success, cancel, pending, already paid. Cash: who pays, when.
5. Cancel in every state where the API allows it, and an honest message where it does not.
6. Not found and someone else's order.

## Group C: account and sign-in
Files: `(auth)`, `(customer)/register`, `(customer)/customer/{settings,support,notifications,terms,wallet}`, `components/{account,auth}`, `e2e/pages/account.spec.ts`. Mockups 03, 04, 12, 13, 14, 24.
1. Mark one and mark all notifications as read must POST, refresh the bell count and show an error on failure. Check your other mutations for the same mistake.
2. Support thread uses the chat layout; new ticket; reply; closed ticket.
3. Phone change, password set and change, profile name and photo, referral code copy and share, sign out, delete account if it exists.
4. Sign-in by code and by password, wrong code, expired code, resend timer, too many attempts, return to the page the user came from.
5. The wallet page is honest: not active yet, and how to pay now.

## Group D: courier at work
Files: `(courier)/courier/{page,radar,orders,earnings,history}`, `components/courier/live`, `components/courier/NavAppButtons`, `components/geo/CourierPresence`, `e2e/pages/courier-live.spec.ts`. Mockups 15, 16, 17, 18, 19, 20, 21, 12.
1. The first press-and-hold after load did not register twice. Find the cause; test with a throttled CPU. A button that is not ready looks and acts disabled, or the press counts.
2. Weight dispute form: the courier sees the new fare before sending. The button waits for the price; on failure there is a retry.
3. When the sender pays cash, the pickup step says how much to take from the sender, after any weight change. The delivery page is worded correctly for both sender and recipient payment. If the API contradicts this, report it.
4. Close pickup points do not hide each other; the selected one is on top.
5. Weight dispute accepted through to delivered: fare, commission, courier share and balance use the new price.
6. Wrong vehicle for the order, order already taken, courier cancel, 404 and 403.
7. Unpaid, payment being checked, paid online: three passes in a row.
8. Error and retry for earnings, history, radar and orders.
9. Payout request: open, resolved and closed.
10. Going online asks for location only then, and explains a refusal.

## Group E: courier account and registration
Files: `(courier)/courier/{register,kyc,profile,settings,vehicles,support,notifications,terms,about}`, the remaining `components/courier/*`, `e2e/pages/courier-account.spec.ts`. Mockups 13, 22, 23, 12, 24.
1. All review results (pending, rejected, needs a visit) share the layout of 23; rejected is on night with the reasons as rows and one button to fix them.
2. Registration steps ride the road; four steps for a minor and three for an adult fit at 360 with only the current label.
3. Vehicle activation: "فعال کردن" returned 200 but the page did not show it. Find the cause, and confirm the previous vehicle becomes inactive.
4. Minor registration through to "sent", with guardian details arriving on the admin side.
5. Rejected courier corrects the documents, resubmits and sees the pending state.
6. Camera and upload: permission refused, slow upload with progress, retry, wrong file type.
7. One spelling, "تأیید". No Latin digits.
8. Bank details, phone change, password, support, notifications as in group C.
