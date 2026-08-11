import { QueryProvider } from '@/components/providers/QueryProvider';
import { AdminSidebar } from '@/components/layouts/AdminSidebar';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <div className="admin-shell" style={{ display: 'flex', minHeight: '100vh', fontFamily: 'Vazirmatn, sans-serif', direction: 'rtl' }}>
        <div className="admin-content" style={{ flex: 1, marginRight: 256, minWidth: 0 }}>
          <div className="admin-topbar" style={{ background: 'var(--cream-50)', borderBottom: '1px solid var(--cream-300)', padding: '12px 32px', display: 'flex', alignItems: 'center', gap: 16, position: 'sticky', top: 0, zIndex: 50 }}>
            <span style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--ink-900)' }}>پنل مدیریت</span>
            <div className="admin-search" style={{ flex: 1, maxWidth: 400, margin: '0 auto', position: 'relative' }}>
              <input placeholder="جستجو..." style={{ width: '100%', padding: '8px 36px 8px 14px', background: 'var(--cream-100)', border: '1px solid var(--cream-300)', borderRadius: 8, fontSize: '0.85rem', color: 'var(--ink-900)', outline: 'none', fontFamily: 'Vazirmatn' }} />
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ink-300)" strokeWidth="2" style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }}><circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/></svg>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', position: 'relative' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--ink-500)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a6 6 0 0 1 6 6c0 4 2 6 2 6H4s2-2 2-6a6 6 0 0 1 6-6z"/><path d="M10 19a2 2 0 0 0 4 0"/></svg>
                <span style={{ position: 'absolute', top: 4, right: 4, width: 8, height: 8, background: 'var(--accent-600)', borderRadius: '50%', border: '1.5px solid var(--cream-50)' }} />
              </div>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--accent-600)', color: 'var(--cream-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>ا</div>
            </div>
          </div>
          <main className="admin-main" style={{ padding: 32, overflowX: 'clip' }}>{children}</main>
        </div>
        <AdminSidebar />
      </div>
    </QueryProvider>
  );
}
