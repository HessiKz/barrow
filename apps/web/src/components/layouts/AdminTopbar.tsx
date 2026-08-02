import { Logo } from '@/components/brand/Logo';

export function AdminTopbar() {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between bg-cream-100 px-4 h-14 border-b border-cream-300 md:mr-64">
      <div className="flex items-center gap-2">
        <Logo size={28} />
        <span className="font-bold">بارو — مدیریت</span>
      </div>
      <span className="text-sm text-ink-500">پنل مدیریت</span>
    </header>
  );
}

export default AdminTopbar;
