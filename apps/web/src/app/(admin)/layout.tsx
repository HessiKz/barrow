import { AdminSidebar } from '@/components/layouts/AdminSidebar';
import { AdminTopbar } from './admin/AdminTopbar';
import '@/styles/admin.css';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-shell admin-root" style={{ display: 'flex', minHeight: '100vh', fontFamily: 'Vazirmatn, sans-serif', direction: 'rtl' }}>
        <div className="admin-content" style={{ flex: 1, marginRight: 256, minWidth: 0 }}>
          <AdminTopbar />
          <main className="admin-main" style={{ padding: 32, overflowX: 'clip' }}>{children}</main>
        </div>
        <AdminSidebar />
      </div>
  );
}
