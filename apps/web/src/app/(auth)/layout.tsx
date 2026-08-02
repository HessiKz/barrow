export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="bx-auth-shell" dir="rtl" style={{ fontFamily: 'Vazirmatn, sans-serif' }}>
      <div className="bx-auth-map" aria-hidden>
        <div className="bx-auth-map-roads" />
        <div className="bx-auth-map-pin bx-auth-map-pin-a" />
        <div className="bx-auth-map-pin bx-auth-map-pin-b" />
        <div className="bx-auth-map-route" />
      </div>
      <div className="bx-auth-card">{children}</div>
    </main>
  );
}
