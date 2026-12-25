'use client';

import { useState } from 'react';
import {
  Avatar, Badge, Bill, BillList, BillSection, BillTotal, Button, Chip, ChipRow, ConfirmDialog, DataTable, DateText,
  Dialog, Done, EmptyState, ErrorState, Field, FilterBar, HoldButton, IconButton, Input, LinkButton, ListRow, Logo,
  Money, OtpInput, PageHeader, PhoneInput, Road, RouteLine, RouteLoader, SectionHeading, Segmented, Select, Sheet,
  SkeletonList, SkeletonStats, SkeletonText, SkyField, SlabBars, StatGrid, StatTile, StatusBadge, StickyAction,
  SuccessCheck, Surface, Switch, Textarea, Timeline, VehicleIcon, toast, useUrlState, type Column,
} from '@/components/ui';
import * as Icons from '@/components/icons/v2';
import { BottomSheet } from '@/components/order/BottomSheet';
import { MapCenterPin } from '@/components/order/MapCenterPin';
import { OrderProgress } from '@/components/order/OrderProgress';
import { ServicePicker } from '@/components/order/ServicePicker';
import { InstallRow } from '@/components/pwa/InstallRow';
import { PushSettingRow } from '@/components/pwa/PushSettingRow';
import { BottomDock } from '@/components/layouts/BottomDock';
import MapView from '@/components/shared/MapView';
import { STATUS, type StatusKind } from '@/lib/status';
import { ApiError } from '@/lib/http/api';
import type { Tier } from '@/lib/store/order-draft';

/* Sample values for the preview only. */
const TIERS = ['on_foot', 'two_wheel', 'hand_cart', 'four_wheel'] as const;
type Row = { id: string; name: string; amount: number; status: string };
const ROWS: Row[] = Array.from({ length: 6 }, (_, i) => ({
  id: String(i),
  name: `نمونه ${(i + 1).toLocaleString('fa-IR')}`,
  amount: 45000 + ((i * 37) % 11) * 9000,
  status: ['placed', 'matched', 'in_transit', 'delivered', 'cancelled'][i % 5],
}));
const COLUMNS: Column<Row>[] = [
  { key: 'name', header: 'نام', cell: (r) => r.name, sortValue: (r) => r.name, primary: true },
  { key: 'amount', header: 'مبلغ', cell: (r) => <Money amount={r.amount} size="sm" />, align: 'end' },
  { key: 'status', header: 'وضعیت', cell: (r) => <StatusBadge status={r.status} /> },
];

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, minWidth: 0 }} data-block={title}>
      <SectionHeading title={title} />
      {children}
    </section>
  );
}

const row = { display: 'flex', flexWrap: 'wrap' as const, gap: 8, alignItems: 'center' };

export function Gallery() {
  const [night, setNight] = useState(false);
  const [on, setOn] = useState(true);
  const [seg, setSeg] = useState<'sms' | 'password'>('sms');
  const [chip, setChip] = useState('all');
  const [amount, setAmount] = useState(124000);
  const [dialog, setDialog] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [mapSheet, setMapSheet] = useState(false);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('417');
  const [held, setHeld] = useState(0);
  const [tier, setTier] = useState<Tier>('four_wheel');
  const [picked, setPicked] = useState<Tier>('two_wheel');
  const [progress, setProgress] = useState(0.62);
  const [q] = useUrlState('q');
  const rows = ROWS.filter((r) => !q || r.name.includes(q));

  return (
    <div style={{ paddingBottom: 'var(--dock-space)' }} className="customer-shell" dir="rtl">
      <SkyField
        brand="بارو"
        actions={<LinkButton href="/dev/ui" variant="white">ورود</LinkButton>}
        title="بار را کجا ببریم؟"
        lead="سفیر پیاده، دوچرخه، چرخ‌دستی یا گاری، همین نزدیکی."
        height={276}
        tone={night ? 'night' : 'day'}
        scene={<VehicleIcon tier="four_wheel" tone={night ? 'night' : 'sky'} size={98} rollIn />}
      />
      <div style={{ padding: '0 var(--gutter)' }}>
        <Surface padded style={{ marginTop: 18, paddingBlock: 8 }}>
          <RouteLine divided origin={{ label: 'از کجا؟', onClick: () => toast('مبدأ'), trailing: <Icons.ChevronLeftIcon size={20} /> }}
            destination={{ label: 'به کجا؟', onClick: () => toast('مقصد'), trailing: <Icons.ChevronLeftIcon size={20} /> }} />
        </Surface>
        <div style={{ marginTop: 12 }}><Button size="lg">ارسال بار</Button></div>
        <SectionHeading title="با چه وسیله‌ای؟" />
        <ServicePicker value={tier} onChange={setTier} />

        <Block title="دکمه‌ها">
          <Button size="lg" icon={<Icons.CheckIcon />}>قبول سفارش</Button>
          <Button size="lg" icon={<Icons.RadarIcon />} loading>دیدن سفارش‌ها</Button>
          <Button size="lg" disabled>ادامه</Button>
          <Button size="lg" variant="secondary">دکمهٔ بزرگ دوم</Button>
          <div style={row}>
            <Button icon={<Icons.BankIcon size={20} />}>درخواست تسویه</Button>
            <Button variant="secondary" icon={<Icons.MessageIcon size={21} />}>گفتگو</Button>
            <Button variant="outline">خطی</Button>
            <Button variant="ghost">ورود با رمز</Button>
          </div>
          <div style={row}>
            <Button variant="danger">لغو سفارش</Button>
            <Button variant="danger-ghost">لغو سفارش</Button>
            <Button loading>ثبت</Button>
            <Button disabled>غیرفعال</Button>
            <Button size="sm" variant="secondary">کوچک</Button>
          </div>
          <div style={row}>
            <IconButton label="بازگشت" variant="float"><Icons.ArrowRightIcon size={24} /></IconButton>
            <IconButton label="گفتگو" variant="tint"><Icons.MessageIcon size={23} /></IconButton>
            <IconButton label="تماس" variant="surface"><Icons.PhoneIcon size={23} /></IconButton>
            <IconButton label="ارسال" variant="ink"><Icons.SendIcon size={25} /></IconButton>
          </div>
          <HoldButton key={held} label="بار را تحویل گرفتم" onConfirm={() => { toast.success('ثبت شد'); window.setTimeout(() => setHeld((h) => h + 1), 1500); }} />
        </Block>

        <Block title="آسمان">
          <Button variant="secondary" onClick={() => setNight((v) => !v)}>{night ? 'روز' : 'شب'}</Button>
          <SkyField shared={false} barTitle="سفارش ۸۲۱۹۱۶۴۰" barSubtitle="نمونه" backHref="/dev/ui" actions={<IconButton label="هم‌رسانی"><Icons.ShareIcon size={23} /></IconButton>}
            title="دنبال سفیر می‌گردیم" lead="سفیری که قبول کند، اینجا نشان داده می‌شود." rings="searching" height={360}
            scene={<VehicleIcon tier="two_wheel" tone="sky" size={104} />} />
          <SkyField shared={false} brand="بارو سفیر" tone="night" title="آفلاین هستید" lead="آنلاین شوید تا سفارش‌های نزدیک را ببینید."
            actions={<IconButton label="اعلان‌ها"><Icons.BellIcon size={27} /><span className="ui-bell-count">۲</span></IconButton>}
            scene={<VehicleIcon tier="two_wheel" tone="night" size={121} />} height={340} />
          <SkyField shared={false} mark={false} title="به مقصد بروید" titleSize={23} lead="۱٫۴ کیلومتر، حدود ۷ دقیقه" style={{ paddingBottom: 14 }} />
        </Block>

        <Block title="ورودی‌ها">
          <Field label="نام گیرنده" hint="همان نامی که سفیر صدا می‌زند"><Input placeholder="نام و نام خانوادگی" /></Field>
          <Field label="شمارهٔ موبایل"><PhoneInput value={phone} onChange={setPhone} /></Field>
          <Field label="وزن (کیلوگرم)" error="وزن باید بیشتر از صفر باشد"><Input inputMode="numeric" defaultValue="۰" /></Field>
          <Field label="نوع بار"><Select placeholder="انتخاب کنید" options={[{ value: 'a', label: 'مدارک' }]} /></Field>
          <Field label="توضیح" optional><Textarea placeholder="مثلاً زنگ واحد دو" /></Field>
          <OtpInput value={otp} onChange={setOtp} />
        </Block>

        <Block title="انتخاب‌ها">
          <ServicePicker value={picked} onChange={setPicked} prices={{ on_foot: 72000, two_wheel: 75000, hand_cart: 113000 }} />
          <Segmented label="روش ورود" value={seg} onChange={setSeg} options={[{ value: 'sms', label: 'کد پیامکی' }, { value: 'password', label: 'رمز عبور' }]} />
          <ChipRow label="وضعیت">
            {[['all', 'همه'], ['active', 'در جریان'], ['done', 'تحویل‌شده'], ['cancel', 'لغوشده']].map(([v, l]) => (
              <Chip key={v} selected={chip === v} count={v === 'all' ? 12 : undefined} onClick={() => setChip(v)}>{l}</Chip>
            ))}
          </ChipRow>
          <Surface padded>
            <Switch label="آنلاین" description="سفارش‌های تازه را ببینید" checked={on} onChange={setOn} />
            <PushSettingRow />
          </Surface>
          <InstallRow dismissible={false} />
        </Block>

        <Block title="برچسب‌ها">
          <div style={row}>
            <Badge tone="ink">۵۷ متر تا مبدأ</Badge><Badge>۱٫۴ کیلومتر</Badge><Badge tone="amber">۳ کیلو</Badge><Badge tone="red">لغو شد</Badge><Done>تحویل شد</Done>
          </div>
          {(Object.keys(STATUS) as StatusKind[]).map((kind) => (
            <div key={kind} style={row}>
              {Object.keys(STATUS[kind]).map((s) => <StatusBadge key={s} kind={kind} status={s} />)}
            </div>
          ))}
        </Block>

        <Block title="ردیف‌ها">
          <ul>
            <li><ListRow icon={<Icons.BellIcon size={23} />} title="اعلان‌ها" subtitle="۳ اعلان خوانده‌نشده" href="/dev/ui" /></li>
            <li><ListRow icon={<Icons.CheckIcon size={23} />} iconTone="green" title="عکس چهره" subtitle="فرستاده شد" /></li>
            <li><ListRow leading={<VehicleIcon tier="on_foot" size={44} />} title="میرداماد، پلاک ۱۴ با نشانی خیلی بلند که باید کوتاه شود" subtitle="دیروز، از ونک" trailing={<><Money amount={72000} /><Done>تحویل شد</Done></>} /></li>
            <li><ListRow icon={<Icons.LogoutIcon size={23} />} title="خروج" danger onClick={() => setConfirm(true)} /></li>
          </ul>
          <Surface>
            <ListRow leading={<Avatar name="نرگس" />} title="نرگس نمونه" subtitle="سفیر دوچرخه" trailing={<IconButton label="تماس" variant="tint"><Icons.PhoneIcon size={23} /></IconButton>} />
          </Surface>
          <StatGrid>
            <StatTile label="سفر امروز" value="۴" />
            <StatTile label="درآمد امروز" value={<Money amount={amount * 100} animate />} />
            <StatTile label="سفر این هفته" value="۱۹" />
          </StatGrid>
          <div style={row}>
            <Button size="sm" variant="secondary" onClick={() => setAmount((a) => a + 59000)}>تغییر مبلغ</Button>
            <Money amount={124000} due /><Money amount={-20000} signed /><Money amount={null} />
          </div>
          <Money amount={1286000} size="xl" animate="in" />
          <SlabBars label="درآمد این هفته" items={[40, 72, 55, 100, 30, 0, 0].map((v, i) => ({ value: v, label: 'شیدسچپج'[i], current: i === 3 }))} />
          <p><DateText value="2026-10-01T08:00:00Z" /></p>
        </Block>

        <Block title="مسیر و راه">
          <Surface padded>
            <RouteLine origin={{ label: 'میدان انقلاب، کوچهٔ آزادی', detail: 'پلاک ۱۰' }} destination={{ label: 'بلوار کشاورز، خیابان قدس', detail: 'پلاک ۲۵' }} />
          </Surface>
          <RouteLine variant="compact" origin={{ label: 'میدان انقلاب' }} destination={{ label: 'میدان ولیعصر، خیابان نمونه با نشانی خیلی خیلی بلند که باید کوتاه شود' }} />
          <Surface tone="sky" padded><Road progress={progress} tier={picked} size={84} moving start="میدان انقلاب" end="میدان ولیعصر" /></Surface>
          <Road progress={progress} tier={picked} onWhite start="ونک" end="میرداماد" />
          <Surface tone="deep" padded><Road progress={progress} tier={picked} inverted /></Surface>
          <OrderProgress status="in_transit" tier={picked} />
          <Button size="sm" variant="secondary" onClick={() => setProgress((p) => (p >= 1 ? 0 : Math.min(1, p + 0.25)))}>جلو بردن</Button>
          <Timeline items={[
            { title: 'مدارک رسید', time: 'امروز ۰۹:۴۰', state: 'done' },
            { title: 'بررسی تیم بارو', time: 'در حال انجام', state: 'current' },
            { title: 'شروع کار', time: 'بعد از تأیید', state: 'todo', icon: <Icons.RadarIcon size={23} /> },
          ]} />
        </Block>

        <Block title="بارنامه و گفتگو">
          <Bill>
            <BillSection><RouteLine origin={{ label: 'میدان انقلاب', detail: 'برداشت ۱۰:۲۴' }} destination={{ label: 'میدان ولیعصر', detail: 'تحویل ۱۰:۵۱' }} /></BillSection>
            <BillSection><BillList items={[{ label: 'گیرنده', value: 'سارا محمدی' }, { label: 'وزن بار', value: '۴ کیلو' }, { label: 'مسافت', value: '۲٫۱ کیلومتر' }]} /></BillSection>
            <BillSection><BillTotal title="کرایه" note="نقدی، پرداخت شد"><Money amount={124000} /></BillTotal></BillSection>
          </Bill>
          <Surface tone="amber" padded>
            <BillTotal title="از گیرنده نقد بگیرید"><Money amount={47000} /></BillTotal>
          </Surface>
          <div>
            <div className="ui-msg">سلام، من جلوی در هستم.<small>۱۰:۲۱</small></div>
            <div className="ui-msg is-mine">سلام. زنگ واحد ۴ را بزنید.<small>۱۰:۲۲</small></div>
          </div>
        </Block>

        <Block title="وسیله‌ها">
          {(['white', 'sky', 'night', 'mono'] as const).map((tone) => (
            <div key={tone} style={{ ...row, justifyContent: 'space-between', padding: 8, borderRadius: 14, background: tone === 'sky' ? 'var(--sky)' : tone === 'night' ? 'var(--night)' : 'var(--wash)' }}>
              {TIERS.map((t) => <VehicleIcon key={t} tier={t} tone={tone} size={52} title={t} />)}
            </div>
          ))}
          <div style={{ ...row, justifyContent: 'space-between' }}>
            {TIERS.map((t) => <VehicleIcon key={t} tier={t} size={52} load={false} state="moving" />)}
          </div>
          <div style={row}>
            {TIERS.map((t) => <VehicleIcon key={t} tier={t} size={24} variant="glyph" />)}
            <Logo size={48} /><Logo size={48} variant="sky" /><Logo size={48} tile />
          </div>
        </Block>

        <Block title="آیکن‌ها">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0, 1fr))', gap: 14 }}>
            {Icons.ICON_NAMES.map((n) => {
              const Icon = Icons[n];
              return <span key={n} title={n}><Icon size={26} title={n} /></span>;
            })}
          </div>
        </Block>

        <Block title="بارگذاری، خالی، خطا">
          <SkeletonStats />
          <SkeletonList rows={2} />
          <SkeletonText />
          <RouteLoader />
          <EmptyState compact title="هنوز باری نفرستاده‌اید" description="اولین سفارش که ثبت شد، اینجا می‌آید." action={<Button variant="secondary">ارسال بار</Button>} />
          <ErrorState compact title="این صفحه باز نشد" error={new ApiError('اینترنت را ببینید و دوباره امتحان کنید.', 500)} onRetry={() => toast('دوباره')} />
          <ErrorState compact error={new ApiError('سفارش‌های باز شما محفوظ‌اند.', 0, 'offline')} onRetry={() => toast('دوباره')} />
          <ErrorState compact error={new ApiError('سفارش پیدا نشد.', 404)} />
          <div style={{ display: 'grid', justifyItems: 'center', gap: 8 }}><SuccessCheck size={132} /><h2>بار رسید</h2></div>
        </Block>

        <Block title="نقشه">
          <div style={{ position: 'relative', height: 420, borderRadius: 20, overflow: 'hidden' }}>
            <MapView
              center={[35.7575, 51.41]}
              zoom={13}
              polyline={[[35.7575, 51.41], [35.752, 51.409], [35.753, 51.398], [35.7445, 51.396]]}
              markers={[
                { id: 'a', lat: 35.7575, lng: 51.41, icon: 'start', label: 'مبدأ' },
                { id: 'b', lat: 35.7445, lng: 51.396, icon: 'end', label: 'مقصد' },
                { id: 'c', lat: 35.7528, lng: 51.404, icon: 'courier', tier: 'two_wheel', selected: true },
              ]}
              showRouteChip={false}
            />
          </div>
          <div style={{ position: 'relative', height: 220, borderRadius: 20, background: '#EAF2F7' }}>
            <MapCenterPin label="تأیید مبدأ" onConfirm={() => toast('تأیید شد')} />
          </div>
        </Block>

        <Block title="پنجره‌ها و پیام‌ها">
          <div style={row}>
            <Button variant="secondary" onClick={() => setDialog(true)}>پنجره</Button>
            <Button variant="secondary" onClick={() => setConfirm(true)}>تأیید</Button>
            <Button variant="secondary" onClick={() => setSheet(true)}>برگهٔ پایین</Button>
            <Button variant="secondary" onClick={() => setMapSheet((v) => !v)}>برگهٔ نقشه</Button>
            <Button variant="secondary" onClick={() => toast.success('سفارش ثبت شد')}>پیام موفق</Button>
            <Button variant="secondary" onClick={() => toast.error('ثبت نشد. دوباره تلاش کنید.')}>پیام خطا</Button>
          </div>
          {mapSheet ? (
            <div style={{ position: 'relative', height: 420, background: 'var(--wash)', borderRadius: 20, overflow: 'hidden' }}>
              <BottomSheet title="بار را از کجا برداریم؟" onBack={() => setMapSheet(false)} footer={<Button size="lg">تأیید مبدأ</Button>}>
                <ListRow icon={<Icons.CircleIcon size={23} />} title="خیابان ولیعصر، کوچهٔ سوم" subtitle="منطقه ۳، تهران" />
              </BottomSheet>
            </div>
          ) : null}
        </Block>

        <Block title="سربرگ و جدول">
          <PageHeader title="سفارش‌ها" backHref="/dev/ui" />
          <FilterBar searchPlaceholder="جستجوی نام" filters={[]} />
          <DataTable caption="نمونه" columns={COLUMNS} rows={rows} rowKey={(r) => r.id} pageSize={3} />
          <StickyAction aboveDock><Button size="lg">دکمهٔ چسبان</Button></StickyAction>
        </Block>
      </div>

      <BottomDock
        ariaLabel="نمونهٔ منو"
        items={[
          { href: '/dev/ui', label: 'خانه', icon: <Icons.HomeIcon size={26} />, activeIcon: <Icons.HomeFillIcon size={26} />, match: () => true },
          { href: '/customer/orders', label: 'سفارش‌ها', icon: <Icons.PackageIcon size={26} />, match: () => false },
          { href: '/order', label: 'ارسال بار', icon: <Icons.PlusIcon size={30} />, center: true, match: () => false },
          { href: '/customer/wallet', label: 'کیف پول', icon: <Icons.WalletIcon size={26} />, match: () => false },
          { href: '/customer/settings', label: 'حساب', icon: <Icons.UserIcon size={26} />, match: () => false },
        ]}
      />

      <Dialog open={dialog} onClose={() => setDialog(false)} title="عنوان پنجره" description="متن کوتاه توضیح." actions={<Button onClick={() => setDialog(false)}>باشه</Button>}>
        <Field label="یادداشت"><Input data-autofocus /></Field>
      </Dialog>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => setConfirm(false)} title="سفارش لغو شود؟" description="بعد از لغو، باید سفارش تازه ثبت کنید." confirmLabel="لغو سفارش" cancelLabel="برگشت" danger />
      <Sheet open={sheet} onClose={() => setSheet(false)} title="برگهٔ پایین" snapPoints={[0.45, 0.9]} footer={<Button size="lg" onClick={() => setSheet(false)}>تأیید</Button>}>
        <p>دستگیره را بالا و پایین بکشید.</p>
        <Field label="نشانی"><Input /></Field>
      </Sheet>
    </div>
  );
}
