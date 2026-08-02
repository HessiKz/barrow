import { QueryProvider } from '@/components/providers/QueryProvider';

export default function CourierLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <main className="mx-auto min-h-screen bg-cream-50" dir="rtl" style={{ maxWidth: 420, fontFamily: 'Vazirmatn, sans-serif' }}>
        {children}
      </main>
    </QueryProvider>
  );
}
