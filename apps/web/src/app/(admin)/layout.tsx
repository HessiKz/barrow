import { QueryProvider } from '@/components/providers/QueryProvider';
import { AdminSidebar } from '@/components/layouts/AdminSidebar';
import { AdminTopbar } from './admin/AdminTopbar';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <div className="admin-shell" style={{ display: 'flex', minHeight: '100vh', fontFamily: 'Vazirmatn, sans-serif', direction: 'rtl' }}>
        <div className="admin-content" style={{ flex: 1, marginRight: 256, minWidth: 0 }}>
          <AdminTopbar />
          <main className="admin-main" style={{ padding: 32, overflowX: 'clip' }}>{children}</main>
        </div>
        <AdminSidebar />
      </div>
    </QueryProvider>
  );
}
