import { AuthMapBackdrop } from '@/components/auth/AuthMapBackdrop';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="bx-auth-shell" dir="rtl">
      <AuthMapBackdrop />
      <section className="bx-auth-sheet">{children}</section>
    </main>
  );
}
