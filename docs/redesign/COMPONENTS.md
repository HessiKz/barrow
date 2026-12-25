# Shared components (design v2)

For page agents. Look at your screen's PNG in `v2/screens`, find each part in the table below, use that component. Do not restyle it or invent variants. Live preview: `/dev/ui` (staging only); its source `app/dev/ui/Gallery.tsx` uses every component.

Import from `@/components/ui` unless another path is shown.

## Rules

- Your CSS: a colocated `*.module.css` next to the page, tokens only. Do not add to `styles/customer.css`, `styles/courier.css`, `base/components/motion.css` or `legacy.css`; ask in your report. `legacy.css` is unlayered and beats everything: stop using its classes, then list the ones your group no longer needs.
- Admin (`app/(admin)`, `components/admin`, `Admin*`) is out of scope.
- Icons only from `@/components/icons/v2`. No lucide. No emoji.
- Show a value only if the API returns it. No delivery codes, arrival times, trip counts or promises that have no data. `OtpInput` is for sign-in codes only.
- One `size="lg"` primary button per screen. Lists are `ListRow`s, not a card per item.
- Money is `Money`, dates `DateText`, statuses `StatusBadge`. Persian digits everywhere (`toPersianDigits`, `formatPersianNumber` from `@barrow/types`). No `toLocaleString` for money.
- Every data view: skeleton, empty, error with retry.
- No inline `style={{}}` or `<style>` blocks left in ported pages beyond one-off spacing.

## Mockup element to component

| Mockup (class or thing) | Use |
|---|---|
| Sky / night top `ui-field-top` | `SkyField` |
| Logo + "بارو" bar; back bar with title | `SkyField brand=` ; `SkyField barTitle= backHref=` |
| Plain bar header (11 orders, lists) | `PageHeader` (sky bar) |
| Vehicle on the field's lower edge | `SkyField scene={<VehicleIcon tone="sky"/>}` |
| Radar rings (08, 16) | `SkyField rings="searching" / "online"` |
| Main button with sky slab | `Button size="lg"` |
| Hold button (19, pickup, cash) | `HoldButton` |
| Soft buttons "گفتگو", "تماس" | `Button variant="secondary"` |
| Blue text link button | `Button variant="ghost"` |
| White button on the field | `Button variant="white"` / `LinkButton variant="white"` |
| Square icon button (float, tint, dark send) | `IconButton variant="float" / "tint" / "ink"` |
| Bell with count | `NotificationBell` (`@/components/layouts/NotificationBell`) |
| Slab tag `ui-badge` | `Badge`, `StatusBadge` |
| Green check text `ui-done` | `Done` (also what `StatusBadge` shows for finished) |
| `ui-h` section heading | `SectionHeading` |
| `ui-surface` washed block; peach; night | `Surface padded`; `tone="amber"`; `tone="deep"`; `tone="sky"` |
| `ui-row` with icon square | `ListRow icon=` |
| Row with vehicle or avatar | `ListRow leading=` |
| Three numbers block (15) | `StatGrid` + `StatTile` |
| Big amount 44 | `Money size="xl"` |
| Ring, sky line, pin | `RouteLine` (`RingMark`, `PinMark` alone) |
| From/to with divider and chevron (01) | `RouteLine divided` |
| Road with vehicle | `Road`, or `OrderProgress` (`@/components/order/OrderProgress`) from a status |
| Bill / بارنامه (10) | `Bill`, `BillSection`, `BillList`, `BillTotal` |
| Week chart (21) | `SlabBars` |
| Vehicle picker (01, 06) | `ServicePicker` (`@/components/order/ServicePicker`) |
| Map sheet `ui-sheet` | `BottomSheet` (`@/components/order/BottomSheet`); modal: `Sheet` |
| Centre pin (05) | `MapCenterPin` (`@/components/order/MapCenterPin`) |
| `ui-sticky` bottom bar | `StickyAction` |
| Dock | already in the layouts |
| Chat bubbles | classes `ui-msg`, `ui-msg is-mine`, time in `<small>` |
| Timeline rows (23) | `Timeline` |
| Success ring and check (20) | `SuccessCheck` |
| Empty / error / offline / not found (24) | `EmptyState`, `ErrorState` |

## Screen skeleton

```tsx
<SkyField barTitle="بارنامه" barSubtitle={number} backHref="/customer/orders" title="بار رسید" titleSize={28}
          height={196} scene={<VehicleIcon tier={o.tier} tone="sky" size={84} rollIn />} sceneAlign="left" />
<div style={{ padding: '0 var(--gutter)' }}>...</div>
```

## SkyField

Props: `tone 'day'|'night'`, `brand`, `barTitle`, `barSubtitle`, `backHref`/`onBack`, `actions`, `leading`, `title` (h1), `titleSize 32|28|23`, `lead`, `children` (between lead and scene: Road, Money, small button), `scene`, `sceneAlign 'center'|'left'`, `rings 'online'|'searching'`, `mark` (watermark, default true), `height` (min px, from the mockup), `shared` (default true: it is the page's `sky` view-transition element; false for any second one), `className`, `style`.

- Changing `tone` wipes day/night by a circle from below. The status bar colour follows automatically. Outside a SkyField use `useStatusColor('night')`.
- One per screen. For screen 18 (header floating over a map) pass `mark={false}` and position it with your class.

## Buttons

`variant`: `primary` (ink), `secondary` (sky-tint), `outline`, `ghost`, `danger`, `danger-ghost`, `white`. `size`: `sm`, `md`, `lg`. `block`, `icon`, `loading`.

```tsx
<Button size="lg" loading={m.isPending}>ثبت سفارش</Button>                 // arrow in the slab
<Button size="lg" icon={<CheckIcon />}>قبول سفارش</Button>                  // check = confirm
<Button size="lg" icon={<RadarIcon />}>آنلاین شوم</Button>                  // radar = look for orders
<LinkButton href="/order" variant="secondary">ارسال بار</LinkButton>
<IconButton label="تماس" variant="tint"><PhoneIcon size={23} /></IconButton>  // label required
<HoldButton key={attempt} label="پول را گرفتم و تحویل دادم" onConfirm={fn} tone="primary|danger" />
<p className="...">برای ثبت، دکمه را نگه دارید.</p>                         // the page prints the hint
```

`HoldButton` also takes `holdingLabel` (screen readers only), `doneLabel`, `holdMs` (1500), `disabled`. It is disabled until the page is interactive.

## Icons

`import { BellIcon } from '@/components/icons/v2'`. Props `size` (24), `className`, `title` (omit when decorative). Colour is `currentColor`.

`HomeIcon HomeFillIcon PackageIcon PackageFillIcon WalletIcon WalletFillIcon UserIcon UserFillIcon RadarIcon RadarFillIcon EarningsIcon EarningsFillIcon HistoryIcon HistoryFillIcon PlusIcon MinusIcon CloseIcon CheckIcon ChevronRightIcon ChevronLeftIcon ChevronDownIcon ChevronUpIcon ChevronsUpDownIcon ArrowLeftIcon ArrowRightIcon ArrowUpIcon ArrowDownIcon BellIcon BellOffIcon SearchIcon SearchOffIcon PhoneIcon PhoneFillIcon MessageIcon MessagePlusIcon SendIcon PinIcon PinFillIcon PinOffIcon LocateIcon NavigationIcon SupportIcon InfoIcon ClockIcon CircleCheckIcon CircleXIcon CircleSlashIcon CircleIcon AlertIcon SettingsIcon SlidersIcon FileIcon CardIcon CashIcon TrashIcon ShieldIcon ShieldAlertIcon PencilIcon LockIcon KeyIcon LogoutIcon CameraIcon ImageIcon ImagePlusIcon CopyIcon CalendarIcon SmartphoneIcon RefreshIcon MenuIcon HourglassIcon WifiOffIcon BoxIcon PackageOpenIcon GiftIcon StarIcon ShareIcon BankIcon NoteIcon WeightIcon RouteIcon TruckIcon`

Back arrow points right (`ArrowRightIcon`), forward is left. Row chevrons are `ChevronLeftIcon`. Regenerate with `node apps/web/scripts/gen-design.mjs`.

## Vehicles and logo

```tsx
<VehicleIcon tier={o.tier} size={98} tone="sky" state="idle|selected|moving" load={false} rollIn transitionName="vehicle" title="گاری" />
<VehicleIcon tier={o.tier} size={24} variant="glyph" />
<Logo size={40} variant="ink|white|sky|current" tile />   <LogoMark height={74} />
```

`tier`: `on_foot`, `two_wheel`, `hand_cart`, `four_wheel`. `tone`: `white` (on white, default), `sky` (on sky), `night` (on night), `mono`. `size` is the height; width is 1.36 x. `glyph` is `size` wide, one colour. Wheels turn only in `selected`/`moving`. Give `rollIn` to the one hero vehicle of a new screen; `transitionName` must be unique on the screen.

## Text, lists, numbers

```tsx
<SectionHeading title="قبلی‌ها" action={<Link href="...">همه</Link>} />
<ul>{rows.map((r) => <li key={r.id}><ListRow ... /></li>)}</ul>     // white page, dividers automatic
<ListRow icon={<BellIcon size={23} />} iconTone="tint|sky|ink|green|red" title="اعلان‌ها" subtitle="..." href="/x" />
<ListRow leading={<VehicleIcon tier={t} size={44} />} title={to} subtitle={when}
         trailing={<><Money amount={a} /><Done>تحویل شد</Done></>} />     // wrap: allow two lines
<Surface padded tone="default|amber|deep|sky|white" title="..." action={...}>...</Surface>
<StatGrid><StatTile value="۴" label="سفر امروز" /><StatTile value={<AnimatedNumber value={n} />} label="تومان امروز" /></StatGrid>   // number only; unit in the label
<Money amount={n} size="sm|md|lg|xl" due signed animate />   // animate="in" rolls once on appear; null shows —
<Badge tone="neutral|blue|amber|green|red|ink|white">۳ کیلو</Badge>      // amber = load or cash due only
<StatusBadge kind="order|payment|kyc|ticket|dispute" status={s} />
<Avatar name={n} src={url} size={44} tone="sky|white" />
<DateText value={o.createdAt} />
<SlabBars label="درآمد این هفته" items={[{ label: 'ش', value: 40000, current: false }]} />
```

## Route, road, bill, timeline

```tsx
<RouteLine origin={{ label, detail, trailing, href, onClick }} destination={{...}} variant="vertical|compact" divided />
<Road progress={0.6} tier={o.tier} size={52} moving onWhite inverted start="ونک" end="میرداماد" />
  // onWhite: in sheets. Default: on the sky. inverted: on night.
<OrderProgress status={o.status} tier={o.tier} start={from} end={to} onWhite={false} size={84} />
<Bill><BillSection><RouteLine .../></BillSection>
  <BillSection><BillList items={[{ label: 'گیرنده', value: name }]} /></BillSection>   // empty values are dropped
  <BillSection><BillTotal title="کرایه" note="نقدی"><Money amount={p} /></BillTotal></BillSection></Bill>
<Timeline items={[{ title, time, detail, state: 'done|current|todo|failed', icon }]} />
```

## Forms and choices

```tsx
<Field label="نام" hint="..." error={err} optional><Input /></Field>
<Field label="موبایل"><PhoneInput value={phone} onChange={setPhone} /></Field>   // latin digits
<OtpInput value={code} onChange={setCode} onComplete={verify} />                 // sign-in only
<Textarea rows={4} />  <Select placeholder="انتخاب کنید" options={[{ value, label }]} />
<Switch label="آنلاین" checked={on} onChange={setOn} loading={busy} />
<Segmented label="روش" value={v} onChange={setV} options={[...]} />
<ChipRow label="وضعیت"><Chip selected count={12}>همه</Chip></ChipRow>
<ServicePicker value={tier} onChange={setTier} href={(t) => `/order?tier=${t}`} />     // home
<ServicePicker value={tier} onChange={setTier} prices={prices} />                     // with prices
<StickyAction aboveDock><Button size="lg">...</Button></StickyAction>
```

## States, overlays, messages

```tsx
<SkeletonList rows={4} /> <SkeletonStats /> <SkeletonPage /> <SkeletonText /> <Skeleton width={80} /> <RouteLoader />
<EmptyState title="هنوز باری نفرستاده‌اید" description="..." action={<LinkButton href="/order" variant="secondary">ارسال بار</LinkButton>} compact />
<ErrorState error={q.error} onRetry={() => void q.refetch()} />   // offline = night, 404 = empty cart
<SuccessCheck size={132} onField />
<Dialog open={o} onClose={close} title="..." description="..." actions={...} />
<ConfirmDialog open onClose onConfirm title="سفارش لغو شود؟" confirmLabel="لغو سفارش" danger loading />
<Sheet open onClose title="..." footer={...} snapPoints={[0.45, 0.9]} />
<BottomSheet size="compact|medium|tall" title="..." onBack={...} footer={<Button size="lg">تأیید مبدأ</Button>} />
toast.success('سفارش ثبت شد'); toast.error('...'); toast('...', { action: { label, onClick } });
```

`Dialog` and `Sheet` trap focus and close on Escape; `data-autofocus` picks the first control.

`DataTable`, `FilterBar`, `useUrlState` still exist for list pages that use them.

## Shells

- Customer and courier layouts give the column, dock, safe areas and offline notice. Content under a SkyField needs `padding: 0 var(--gutter)`. The dock space is reserved by `.has-dock`.
- `/order*` is the full-screen map flow without a dock. The sheet height is `--order-sheet-h` on `<html>`.
- Install and push rows: `<InstallRow />` (`@/components/pwa/InstallRow`), `<PushSettingRow />`.
- Unread count: only via `NotificationBell`; after marking read, invalidate `UNREAD_NOTIFICATIONS_KEY`.

## Fetching

```ts
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
const q = useQuery({ queryKey: ['order', id], queryFn: () => apiFetch<Order>(`/api/orders/${id}`) });
if (q.error && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
if (!q.data) return <SkeletonPage />;
```

`apiFetch(url, { json })` posts. `ApiError` has `status` (0 = no answer), `code`, `data`, a Persian `message`. Do not use bare `fetch().then(r => r.json())`.

## Map

```tsx
import MapView from '@/components/shared/MapView';
<MapView center={[lat, lng]} zoom={14}
  markers={[{ id, lat, lng, icon: 'start|end|courier', tier, label, selected }]}
  polyline={line} showRouteChip={false} insets={{ top: 64, bottom: 280 }} onMarkerClick={fn} />
```

Pass `insets` whenever something floats over the map; do not position `.bx-map-tools` from page CSS. The map has its own loading state. The container needs a size.

## Motion

Already handled: page transitions, the shared sky, vehicle roll-in (`rollIn`), thumb slide, road movement, sheet curve, slab press, success ring, reduced motion. Use `className="ui-stagger"` on a list for the first-load stagger; `useRouter` from `@/lib/motion/navigation` for programmatic navigation. Add no other page animation.

## Old token names

`--blue-deep --blue-tint --surface-2 --amber* --veh-* --fs-34 --ease-enter` are aliases kept for unported pages. Use the new names: `--sky --sky-tint --wash --peach --peach-tint --load --load-ink --ink --ink-2 --navy --night --night-ink --blue --line --line-strong --green* --red*`, `--fs-13/15/17/20/26/32/44`, `--r-control/surface/sheet`, `--ease-out/move/drawer`.
