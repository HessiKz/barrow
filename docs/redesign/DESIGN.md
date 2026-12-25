# Barrow design v2

This replaces the first design direction. It covers **customer, courier, sign-in and shared screens. The admin panel is out of scope and keeps the look of the live site.**

The design is finished work. If you are building it, copy it; do not reinterpret it. If something is missing or does not fit real data, use the closest pattern below and say so in your report.

| What | Where |
|---|---|
| Tokens and shared styles | `docs/redesign/v2/kit.css` |
| 26 screens, HTML and PNG at 390x844 (25 and 26: incoming offer, see `DISPATCH.md`) | `docs/redesign/v2/screens/` |
| UI icons (81) and rules | `docs/redesign/v2/src/icons.js`, `icons/*.svg` |
| Vehicles and logo vector | `docs/redesign/v2/src/veh.js`, `vehicles/*.svg` |
| Regenerate | `node docs/redesign/v2/src/screens.js`, `node docs/redesign/v2/src/export-svg.js` |

## The idea
Everything is built from three parts of the logo.
1. **The slab**: a 60° bar with an oblique cut. It is the handle of every cart, the end of every main button, the shape of every status tag, the top of every chart bar.
2. **The open ring**: a heavy circle with a gap at the upper left. It is every wheel, the origin marker, the spinner, the radar, the success mark.
3. **The notch**: a half circle cut from a base. It is the wheel arch, the seat of the main dock button, the tear line of the bill, the door of the home icon.

**The top of a screen is the sky; the vehicle stands on its lower edge; the page below is the ground.** The sky shows the state: day (`--sky`) when something is on or going well, night (`--night`) when it is off (courier offline, wallet disabled, no internet). Put the boldness there and keep the rest quiet.

## Colour
Sky `#66BDEA` is the logo colour and is used in large fields, never as text on white. Ink `#0B2B45` is text, the main button and the route. Peach `#F6D0AC` and `#E8883A` mean load or cash due, nothing else. Blue `#0E6BA8` is for text links only. Green and red only for done and failed. All pairs in the kit are checked (text at least 4.5:1, input borders 3:1); do not add new pairs without checking them. The page is white; groups use `--wash`, without outlines or shadows. Shadows only on things that float over a map, plus sheets and the dock.

## Type
Kufam 700-800 for headings and the brand name. Estedad for everything else, **including all digits** (Kufam's zero is a dot, so its font-face excludes digits). Sizes 13, 15, 17, 20, 26, 32, 44. Money on an offer, balance or success screen is 44/900. Persian text never gets letter-spacing. Self-host the subset files in `v2/fonts` (OFL licences included); preload Estedad and Kufam Arabic; remove Vazirmatn outside admin.

## Icons
24 grid, stroke 2.25, butt caps, mitred joins, 60° slants, 45° gap at the upper left on rings of radius 4.2 or more, notch radius 3. Use only this set on customer, courier and sign-in screens: no lucide. Dock icons switch from outline to the `...Fill` drawing when active. Vehicles have three paints: `a` on white, `c` on sky, `g` one colour. The vehicle box is 120 x 88.4 so wheels and feet touch the line they stand on. All vehicles face left (forward in RTL).

## Components
- **Main button** (`ui-btn--lg ui-btn--primary`): label on the right, sky slab with an icon on the left. The icon says what happens: arrow = next step, check = confirm, radar = look for orders. One per screen. While loading, the open ring turns inside the slab and the label stays.
- **Hold button** (`ui-hold`, screen 19): for actions that cannot be undone (delivered, cash received, pickup). At rest it looks like the main button; while held, the slab grows across it in 1.5s. Under it: "برای ثبت، دکمه را نگه دارید."
- **Tag** (`ui-badge`): slab shape. Only for a state that needs attention or a key fact. A finished order gets quiet green text with a check (`ui-done`), not a tag.
- **Road** (`ui-road`): progress. The order's own vehicle stands on it, wheels touching.
- **Route** (`ui-route`): ring, sky line, pin.
- **Bill** (`ui-bill`, "بارنامه"): one notched ticket for order detail and payment summary.
- **Rows**: divider lines on white, tinted icon square on the right. No cards around single items.
- **Dock**: white bar with a notch, dark round main button sitting in it.
- **Fields**: label above, 54px, visible border, ink border plus sky ring on focus.
- **Empty** = empty cart. **Error** = cart with the box fallen off. **Offline** = night.

## Motion
Every animation answers an action or shows a change of state. Only transform, opacity, clip-path and stroke offset.
- Press: scale .97 in 140ms, and the slab stretches to 1.12.
- Page change: forward from the left, back from the right, 260ms `--ease-out`; dock tabs cross-fade. The sky field stays in place (shared `view-transition-name: sky`) and its height and colour change, so screens feel like one continuous scene.
- A new screen: the vehicle rolls in from the right along the ground once, 520ms `--ease-out`, wheels turning, then stops.
- Vehicle chosen: the sky slab slides to it (one shared thumb), 220ms.
- Going online or offline: night turns to day by a 480ms circle clip from the button upward; wheels start or stop; radar rings expand while online.
- Searching: the three rings pulse outward in turn, 2.4s loop.
- Road: the vehicle moves to its new place in 700ms `--ease-move` when the status changes; wheels turn only while an order is moving.
- Sheets follow the finger and settle with `--ease-drawer`, 420ms. A quick flick closes or opens.
- Success: the ring draws, then the check, 600ms together; the amount rolls once.
- Lists: first load only, up to 6 rows, 30ms apart.
- Loading: skeletons shaped like the content. Anything under 200ms shows nothing.
- `prefers-reduced-motion`: fades only. Loops pause off screen. No animation is started by typing.
- Every transition can be interrupted. Never delay navigation.

## Phone behaviour
Hover styles only inside `@media (hover:hover)`. Use `dvh`, safe areas, `touch-action: manipulation`, inputs at 16px or more, no text selection on controls, `overscroll-behavior` on sheets, status bar colour matching the field (sky or night). Tap targets at least 44px. No sideways scroll at 360px. From 900px wide, the 480px app column sits on `--wash`.

## Words
Plain Persian from the user's side. A button says what happens and the message after it uses the same verb. Errors say what happened and what to do next. Never write that something is possible when it is not.

## Real data only
The mockups contain sample values. Show a value only if the API returns it; see "Live order: which values are real" in API-CONTRACT.md. There is **no delivery code, no arrival time and no minutes left** (one exception: the incoming offer has a real time to the pickup, see `DISPATCH.md`), and ratings are empty on live data. Walking time may be shown only for پیاده. Times of steps that happened (picked up at, delivered at) are real. Keep every working feature that exists today, even if a mockup does not show it, and place it using the patterns above.

## Screens without their own mockup
| Screen | Build from |
|---|---|
| Notifications, support list, terms, about, vehicles, courier history | 13 (rows) with the short field header of 11 |
| Support thread | 12 |
| New ticket, profile edit, phone change, bank, password, dispute forms, register | 07 (form) with sticky main button |
| Login as courier | 03 with the courier's wording |
| Payment result | 20 for success; night field for failure or cancel |
| KYC rejected | 23 on night, with reasons as rows and one button to fix |
| Order cancelled, not found | 24 patterns |
| Weight dispute (customer) | 09 sheet with a peach block |
