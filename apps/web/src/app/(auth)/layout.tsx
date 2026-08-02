export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-cream-50 p-4" style={{ fontFamily: 'Vazirmatn, sans-serif' }}>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
