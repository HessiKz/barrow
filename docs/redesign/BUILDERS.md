# Builder instructions

The exact text each builder was started with, saved at the pause on 2026-12-24.
Use it to start a fresh builder when the old one cannot be resumed. Read `STATE.md` first.

## Admin restore

Agent `ab2a3f60a48c84f63`, Sonnet.

````text
Restore the original admin panel on a redesign branch. WT = /opt/barrow/.claude/worktrees/redesign-osm (branch redesign-osm). First read fully WT/docs/redesign/BRIEF.md (hard limits: this machine is a live production host), then STAGING.md and API-CONTRACT.md in the same folder.

Situation: commit efb277d is what runs on the live site. On this branch the admin panel was redesigned (commits fbf1eb0, 0bc37cd, 70839f2, c39e44e, e5d3bb4, 7b66576, 3eece75 and parts of 1fcd2cb, 15ec837, b506a74 and others). The owner has now said the admin panel is not part of this task and must not be changed. So /admin must look and behave as in efb277d, while the rest of the app gets a new design from other agents.

You own: apps/web/src/app/(admin), components/admin, components/layouts/Admin*, styles/admin*.css, lib/admin, e2e/pages/admin*, and admin-only BFF routes under app/api. Do not edit anything else. Shared components (components/ui, components/shared, components/layouts others, styles/components.css, tokens) are being rewritten by another agent at the same time, so admin must stop depending on them.

Do this:
1. Bring back the admin page files, AdminPage.tsx, AdminSidebar, AdminTopbar and admin layout from efb277d (git show efb277d:path > path; do not use checkout/reset). Put copies of the old shared pieces admin used (old ui button/card/input/select/dialog/table/tabs/badge/toast and so on, old PasswordCard if admin profile shows it) under components/admin/legacy/ and point admin imports there. Only what is really imported.
2. Restore the old styles for admin only: take the rules and variables admin used from efb277d's globals.css into styles/admin.css, scoped under one admin wrapper class so they cannot affect customer or courier pages, and so the new global styles and tokens do not change admin. Include portals (dialogs, dropdowns, toasts rendered outside the wrapper). Admin keeps the Vazirmatn font and lucide icons.
3. The API changed on this branch (paged lists, order money detail, KYC, tickets, commissions, payouts and so on). Adapt data loading so every admin page works with the current API: in the admin BFF routes or small mappers in lib/admin, not by changing the visible UI. Do not change Go code; another agent is editing it (migrations 024/025, admin list and KYC handlers). If an endpoint cannot support the old page, report the exact need.
4. The admin map pages used Neshan, which is gone. Replace only the map surface with the app's MapView from components/shared (its API stays the same), keeping the old page layout around it. Vehicle images: keep what the old admin showed as long as those files exist in public/icons/services; do not delete them.
5. Keep bug fixes that are invisible or strictly needed for a page to work (security, wrong amounts, crashes). Do not keep new layout, new columns, new filters or new wording. List in the report every visible difference from efb277d that remains and why.
6. Replace the redesigned admin e2e specs with a small spec that opens every admin page, and does the main actions that existed (KYC approve/reject, order view, ticket reply, commission/tariff/settings save, user role/block) against staging data.

Compare with the live look: baseline screenshots of the efb277d admin are in /var/tmp/barrow-shots/baseline/{admin,journey-admin-config,journey-admin-kyc}. Take yours at the same sizes into /var/tmp/barrow-shots/v2/admin and view each pair with the Read tool. Staging web is http://localhost:13000 (dev server, hot reload, never stop it), admin login 09000000001 / Staging123. Confirm that opening admin and then going to the customer home by link, and the other way, does not leak styles in either direction.

Commit early in small steps by explicit path, with "restore admin" in the message of the first commit that removes admin's dependence on components/ui. Typecheck through heavy.sh. Report in under 500 words: commits, what you ran and its result, page-by-page status, remaining visible differences, what you could not verify.
````

## Foundation

Agent `a586a5d7101a7b269`, Sonnet.

````text
You build the shared foundation of a finished design. WT = /opt/barrow/.claude/worktrees/redesign-osm (branch redesign-osm). First read fully: WT/docs/redesign/BRIEF.md (hard limits: this machine is a live production host), WT/docs/redesign/DESIGN.md, WT/docs/redesign/v2/kit.css, WT/docs/redesign/v2/src/{veh,icons,screens}.js, WT/docs/redesign/COMPONENTS.md, WT/docs/redesign/STAGING.md. Open the PNGs in WT/docs/redesign/v2/screens and WT/docs/redesign/v2/overview.png with the Read tool. The design was made by the lead and is final: port it exactly, do not redesign.

You own: packages/config (tokens), apps/web/src/styles/{base,components,motion,customer,courier}.css, apps/web/src/components/{ui,icons,brand,motion,layouts (except Admin*),shared,snapp,pwa}, the MapLibre theme and marker/pin code under apps/web/src/lib/maps and components/shared, components/order/{MapCenterPin,ServicePicker,OrderProgress,BottomSheet}*, app/layout.tsx, app/{error,not-found,loading,offline}* at the root, app/dev/ui, public/fonts, public/icons, manifest. Do NOT touch app/(admin), components/admin, components/layouts/Admin*, styles/admin*, Go code, or page files in (customer)/(courier)/(auth): another agent is restoring admin right now, and page agents start after you. styles/legacy.css: only remove rules nothing uses.

Admin note: the admin agent is restoring the live site's admin with its own scoped stylesheet and its own copies of old components, so you do not need to keep ui-* classes looking good in admin; but do not delete admin/table classes or exported components that app/(admin) still imports until that agent has committed (check git log for "restore admin"). If still not there when you finish, leave them.

Build:
1. Tokens: put the kit values in packages/config/src (colors.ts, typography.ts, generator) and regenerate tokens.css. Keep the old names that pages still use (--blue-deep, --blue-tint, --surface-2, --amber, --amber-tint, --amber-ink, --veh-*, --fs-34 and so on) as aliases to the nearest new value so pages keep working while they are ported; mark them in one block "aliases, remove after the port".
2. Fonts: Kufam (Arabic subset, digits excluded by unicode-range) and Estedad (Arabic + Latin) from docs/redesign/v2/fonts into public/fonts with the licence files; preload the two Arabic files; font-display swap with a size-adjusted fallback to avoid layout shift. Leave the Vazirmatn file for admin.
3. Icons: generate one TSX file with a named, tree-shakable component per icon from icons.js (props: size, className, title; decorative by default), via a small committed script, so the drawings are never retyped. Replace the dock icons and every lucide import in files you own. Export a clear name list for the page agents.
4. Vehicles: replace the four vehicles in components/icons/vehicles with the drawings from veh.js, viewBox 0 0 120 88.4, same VehicleIcon API plus a tone prop: 'white' (paint a), 'sky' (paint c), 'night' (paint c with sky wheels), 'mono' (paint g, used by variant="glyph"). An option for no load. Wheels keep class veh-wheel and turn around their own centre, legs veh-leg-a/b step around the hip (64,54 in the drawing's own coordinates). Logo.tsx becomes the inline vector from veh.js (LOGO path) with colour variants instead of the webp.
5. Components as in kit.css and the mockups: Button with the slab (lg primary renders ui-btn-slab with an icon prop, default arrowLeft; while loading the open ring spins in the slab), IconButton, StatusBadge/ui-badge as slab tag and the quiet "done" text, Surface, ListRow with icon square, Money (xl 44/900), RouteLine (ring, sky line, pin) and Road (horizontal progress with the vehicle standing on it), Bill, SkyField (new: tone day/night, bar, title, lead, scene slot, watermark mark, optional map/road slot; view-transition-name "sky"), BottomDock with the notch, sheets, dialog, fields, OTP cells, switch, segmented, chips, toast, skeletons, empty/error/offline states with the carts, success check as ring plus check, spinner as open ring, hold button with the slab look, Timeline, Avatar. Keep existing component APIs working where possible so untouched pages still compile and run.
6. Map theme: land #EAF2F7, roads white, parks #CFE8D3, water #A9D8F2, labels ink-2, route line ink #0B2B45 7px on white 13px casing; ring marker for origin, pin for destination, dark label chips; vehicle marker is a sky circle with white border and the vehicle in 'sky' tone; centre pin as in screen 05. Raster and Leaflet fallbacks get the same markers.
7. Motion exactly as the Motion section in DESIGN.md: a shared sky element across pages, roll-in of the vehicle, day/night circle clip, radar rings, road movement, sheet curve, slab press, success ring, reduced motion.
8. ServicePicker as in screens 01 and 06 with one sliding sky thumb.
9. App icons, theme colour and manifest colours: keep the existing logo artwork; status bar colour follows the field (sky or night) through a small helper used by SkyField.
10. Update /dev/ui gallery to show every component and state, and rewrite docs/redesign/COMPONENTS.md: props, one short example each, and a table "mockup element -> component", so page agents (cheaper models) can work from it without guessing.

Check: typecheck through heavy.sh; unit tests that exist; look at /dev/ui on staging (http://localhost:13000, dev server already running, never stop it) at 390 and 360 and compare with the mockups by eye; run axe or a contrast check on the gallery if a tool is already installed; no console errors. Save screenshots to /var/tmp/barrow-shots/v2/foundation. Commit in small steps by explicit path; commit steps 1-5 as early as you can because five page agents wait for them. Report in under 500 words: commits, what you ran and saw, differences from the mockups that remain, anything you could not verify.
````

Second message, the work that was open at the pause:

````text
I reviewed the gallery against the mockups and accept it. Five page agents are now building on it, so from here keep every component API stable and tell me before any breaking change.

Please finish what you listed as open, each confirmed in a browser at 390 and 360, in runs of about a minute through heavy.sh:
1. Map: in my gallery capture the map was still on its skeleton after about 7 seconds. Find out whether it paints, how long it takes, and check theme, ring and pin markers, vehicle marker, centre pin, plus the raster and Leaflet fallbacks by blocking the vector source.
2. Night/day wipe, shared sky between two real pages (dashboard to orders and back), roll-in, radar rings, road movement, thumb slide in ServicePicker, sheet drag with flick and interruption, dialog, toast. Record frames, not only an end state. Check that a second tap during any of them still works.
3. Reduced motion: only fades. Loops stop off screen.
4. Estedad fallback: measure layout shift on a cold load of /dashboard with the font delayed. Use a fallback that exists on Android and iOS (sans-serif system font); aim for CLS under 0.05.
5. Money unit wrapping in a narrow StatGrid.
6. legacy.css: remove rules that nothing in customer, courier, auth or admin uses. Leave the rest until the page agents finish.
7. Remove aliases and NavIcons only when no file uses them; not now if pages still do.
COMPONENTS.md now says that page CSS lives in module files; keep that. Commit by explicit path and report under 400 words.
````

## Group A, ordering

Agent `ac5624ed0caaa2422`, Haiku.

````text
You put existing, working pages into a finished design. WT = /opt/barrow/.claude/worktrees/redesign-osm (branch redesign-osm); work only there. Your group is **Group A: ordering**.

Read fully, in this order, before editing: WT/docs/redesign/BRIEF.md (hard limits: this machine is a live production host), DESIGN.md, PAGES.md (your files, your mockups and your numbered items are under "Group A"), COMPONENTS.md, STAGING.md, and the ordering and "Live order" parts of API-CONTRACT.md. Then open every mockup PNG of your group in WT/docs/redesign/v2/screens with the Read tool, and read the markup of those screens in WT/docs/redesign/v2/src/screens.js.

How to work: take one page at a time. Read the current page, list its functions and states for yourself, rebuild the layout with the components from COMPONENTS.md so it matches the mockup, keep every function and state, look at it in the browser at 390 and 360 next to the mockup, fix the differences, commit, go on. Order: dashboard (guest, signed in, live order, empty), order map steps (origin, destination, vehicle), details, placed. After the pages, close the numbered items, each with a browser test.

Points to watch:
- When a live order exists, home shows that order in the sky field; otherwise the question. There is no arrival time and no delivery code in the API; use the times of steps that happened.
- The home map strip is gone in the new design; keep the map preloading.
- In the map steps the back button and the search box float over the map; the sheet holds title, choice and main button.
- The vehicle weight limit line in screen 06 appears only if the API gives the limit.
- Money, order creation and price-change logic must not change in behaviour.
Screenshots: /var/tmp/barrow-shots/v2/ordering. Use customers 09000000011, 09000000012, 09000000013 and a guest. Report as PAGES.md describes, under 500 words, honestly: what matches, what differs, what you did not check.
````

## Group B, following an order

Agent `a7f3d68750b8ded27`, Haiku.

````text
You put existing, working pages into a finished design. WT = /opt/barrow/.claude/worktrees/redesign-osm (branch redesign-osm); work only there. Your group is **Group B: following an order**.

Read fully, in this order, before editing: WT/docs/redesign/BRIEF.md (hard limits: this machine is a live production host), DESIGN.md, PAGES.md (your files, your mockups and your numbered items are under "Group B"), COMPONENTS.md, STAGING.md, and the "Live order", "Weight dispute" and payment parts of API-CONTRACT.md. Then open every mockup PNG of your group in WT/docs/redesign/v2/screens with the Read tool, and read the markup of those screens in WT/docs/redesign/v2/src/screens.js.

How to work: take one page at a time. Read the current page, list its functions and states for yourself, rebuild the layout with the components from COMPONENTS.md so it matches the mockup, keep every function and state, look at it in the browser at 390 and 360 next to the mockup, fix the differences, commit, go on. Order: orders list, order detail (the bill), live tracking, chat, weight dispute, payment and payment result. After the pages, close the numbered items, each with a browser test.

Points to watch:
- There is no arrival time and no delivery code. The peach block on the tracking sheet shows the fare and who pays it how. Show completed trips only from `courier.completedTrips`; hide the rating when absent.
- The courier marker on the map is the sky circle with the order's own vehicle; it moves smoothly to each new position.
- The bill leaves out rows without a value.
- The chat component is also opened from courier pages; it must work from both sides.
- Payment and dispute logic must not change in behaviour. Payments on staging go to the local stub only.
- After payment is confirmed, the success state shows only when the server says so.
Screenshots: /var/tmp/barrow-shots/v2/following. Use customers 09000000011 and 09000000012, and couriers 09000000021 to 09000000024 to move orders forward through the API. Report as PAGES.md describes, under 500 words, honestly: what matches, what differs, what you did not check.
````

## Group C, account and sign-in

Agent `a3fa41a1a20e45d56`, Haiku.

````text
You put existing, working pages into a finished design. WT = /opt/barrow/.claude/worktrees/redesign-osm (branch redesign-osm); work only there. Your group is **Group C: account and sign-in**.

Read fully, in this order, before editing: WT/docs/redesign/BRIEF.md (hard limits: this machine is a live production host), DESIGN.md, PAGES.md (your files, your mockups and your numbered items are under "Group C"), COMPONENTS.md, STAGING.md, and the sign-in, notifications, tickets and profile parts of API-CONTRACT.md. Then open every mockup PNG of your group in WT/docs/redesign/v2/screens with the Read tool, and read the markup of those screens in WT/docs/redesign/v2/src/screens.js.

How to work: take one page at a time. Read the current page, list its functions and states for yourself, rebuild the layout with the components from COMPONENTS.md so it matches the mockup, keep every function and state, look at it in the browser at 390 and 360 next to the mockup, fix the differences, commit, go on. Order: customer login (phone, code, password), the login window that opens over other pages, courier login, account home, notifications, support list, new ticket, ticket thread, phone change, register, terms, wallet. After the pages, close the numbered items, each with a browser test.

Points to watch:
- The login window over other pages shows the same steps as the login page in a sheet, and returns the user to what they were doing.
- The code length, resend time and attempt limits come from the current code and API, not from the mockup. Autofill of the SMS code must keep working.
- Components in components/auth and components/account are also used by courier pages (settings, phone change, password). Keep their props, and check those courier pages still work. The admin panel has its own copies: do not touch admin.
- The wallet stays disabled; the page says so plainly on the night field with the empty cart.
Screenshots: /var/tmp/barrow-shots/v2/account. Use customers 09000000011, 09000000012, 09000000013 and a guest. If you change a password or phone of a seeded user in a test, change it back. Report as PAGES.md describes, under 500 words, honestly: what matches, what differs, what you did not check.
````

## Group D, courier at work

Agent `ae4e8ba514486c1da`, Sonnet.

````text
You put existing, working pages into a finished design. WT = /opt/barrow/.claude/worktrees/redesign-osm (branch redesign-osm); work only there. Your group is **Group D: courier at work**, the hardest group: live location, money and press-and-hold steps.

Read fully, in this order, before editing: WT/docs/redesign/BRIEF.md (hard limits: this machine is a live production host), DESIGN.md, PAGES.md (your files, your mockups and your numbered items are under "Group D"), COMPONENTS.md, STAGING.md, and the "Live order", "Weight dispute", "Courier earnings", status and payment parts of API-CONTRACT.md. Then open every mockup PNG of your group in WT/docs/redesign/v2/screens with the Read tool, and read the markup of those screens in WT/docs/redesign/v2/src/screens.js.

How to work: take one page at a time. Read the current page, list its functions and states for yourself, rebuild the layout with the components from COMPONENTS.md so it matches the mockup, keep every function and state, look at it in the browser at 390 and 360 next to the mockup, fix the differences, commit, go on. Order: home offline and online, radar and offer, active order (to pickup, picked up, in transit), deliver and done, weight dispute, orders and history, earnings. After the pages, close the numbered items, each with a browser test.

Points to watch:
- Offline is night, online is day; the change uses SkyField's tone switch. When there is an active order, home shows that order in the field instead.
- Mockup 18 shows one action per step: the header says where to go, the sheet has address, person, cash to take, and the step's button. Steps that cannot be undone use HoldButton.
- The hold button was rebuilt (commit 1b49c33) and is now disabled until the page is interactive; confirm the first hold works on the real pages under CPU throttling.
- `matched` orders returning from an accepted dispute still need pickup; the "check the weight first" note is stale there, and the report button is hidden once a dispute exists.
- The balance can be negative after cash trips (commission owed); say so in plain words. The week chart uses `weekDays`; Saturday first; future days are 0.
- Distance to pickup is a straight line; there are no arrival minutes.
- Payment rules and API calls must not change in behaviour.
Screenshots: /var/tmp/barrow-shots/v2/courier-work. Use couriers 09000000021 to 09000000024, 09000000030, and create orders as customer 09000000012. Report as PAGES.md describes, under 500 words, honestly: what matches, what differs, what you did not check.
````

## Group E, courier account and registration

Agent `a77f5a0edb54e1572`, Haiku.

````text
You put existing, working pages into a finished design. WT = /opt/barrow/.claude/worktrees/redesign-osm (branch redesign-osm); work only there. Your group is **Group E: courier account and registration**.

Read fully, in this order, before editing: WT/docs/redesign/BRIEF.md (hard limits: this machine is a live production host), DESIGN.md, PAGES.md (your files, your mockups and your numbered items are under "Group E"), COMPONENTS.md, STAGING.md, and the courier registration, KYC, vehicle, bank and ticket parts of API-CONTRACT.md. Then open every mockup PNG of your group in WT/docs/redesign/v2/screens with the Read tool, and read the markup of those screens in WT/docs/redesign/v2/src/screens.js.

How to work: take one page at a time. Read the current page, list its functions and states for yourself, rebuild the layout with the components from COMPONENTS.md so it matches the mockup, keep every function and state, look at it in the browser at 390 and 360 next to the mockup, fix the differences, commit, go on. Order: registration (identity, guardian for minors, documents, terms, sent), review results (pending, rejected, needs a visit), profile, vehicles and vehicle detail, settings, bank, phone, support list, new ticket, thread, notifications, terms, about. After the pages, close the numbered items, each with a browser test.

Points to watch:
- The registration header is a short sky field with the road; the walker or chosen vehicle moves to the next step. Only the current step is named.
- Camera and upload pages keep working with the existing capture code; only their look changes. Test with Playwright's fake camera.
- Make no promise about review time or SMS that the app does not keep.
- Components from components/auth and components/account belong to group C (being rebuilt now); use them, do not edit them.
- The orders, radar, earnings and home pages belong to group D.
Screenshots: /var/tmp/barrow-shots/v2/courier-account. Seeded couriers for each state are listed in STAGING.md (025 pending, 026 rejected, 027 visit, 028 no profile, 029 minor pending, 031 minor approved); register new ones with other synthetic numbers starting 0900. Report as PAGES.md describes, under 500 words, honestly: what matches, what differs, what you did not check.
````
