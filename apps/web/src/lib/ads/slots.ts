export type AdSlotId =
  | 'home_below_cta'
  | 'orders_list'
  | 'wallet'
  | 'courier_home'
  | 'order_placed';

export type AdCreative = {
  id: string;
  title: string;
  subtitle: string;
  sponsor: string;
  href?: string;
  /** گرادیان تمیز برای بنر تا وقتی تصویر واقعی نداریم */
  tone: 'sand' | 'sage' | 'ink' | 'rose';
};

/** بنرهای نمونه — بعداً از API/پنل ادمین پر می‌شوند */
export const AD_SLOTS: Record<AdSlotId, AdCreative[]> = {
  home_below_cta: [
    {
      id: 'home-1',
      title: 'بسته‌بندی حرفه‌ای مرسوله',
      subtitle: 'کارتن و ملزومات ارسال با تخفیف ویژه فرستندگان بارو',
      sponsor: 'پک‌لاین',
      href: '#',
      tone: 'sand',
    },
  ],
  orders_list: [
    {
      id: 'orders-1',
      title: 'بیمه مرسوله تا ۵۰ میلیون',
      subtitle: 'پوشش کامل در مسیرهای شهری',
      sponsor: 'ایمن‌بار',
      href: '#',
      tone: 'sage',
    },
  ],
  wallet: [
    {
      id: 'wallet-1',
      title: 'شارژ کیف پول با هدیه',
      subtitle: 'با هر افزایش موجودی، اعتبار تبلیغاتی بگیرید',
      sponsor: 'بارو پارتنر',
      href: '#',
      tone: 'ink',
    },
  ],
  courier_home: [
    {
      id: 'courier-1',
      title: 'لوازم ایمنی سفیران',
      subtitle: 'کلاه و جلیقه بازتابی با شرایط ویژه',
      sponsor: 'سیفتی‌شاپ',
      href: '#',
      tone: 'rose',
    },
  ],
  order_placed: [
    {
      id: 'placed-1',
      title: 'جعبه آماده ارسال',
      subtitle: 'تا تحویل سفیر، بسته‌بندی را تکمیل کنید',
      sponsor: 'کارتن‌یار',
      href: '#',
      tone: 'sand',
    },
  ],
};
