export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="bx-auth-shell" dir="rtl" style={{ fontFamily: 'Vazirmatn, sans-serif' }}>
      <div className="bx-auth-card">{children}</div>
    </main>
  );
}
