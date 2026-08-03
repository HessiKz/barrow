export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="bx-auth-shell bx-auth-shell--plain" dir="rtl">
      <section className="bx-auth-sheet bx-auth-sheet--plain">{children}</section>
    </main>
  );
}
