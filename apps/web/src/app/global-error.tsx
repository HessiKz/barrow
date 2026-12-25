'use client';

/** Replaces the whole document when the root layout fails, so it styles itself. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="fa" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          textAlign: 'center',
          background: '#FFFFFF',
          color: '#0B2B45',
          fontFamily: 'Estedad, Tahoma, sans-serif',
          lineHeight: 1.8,
        }}
      >
        <title>بارو</title>
        <div role="alert">
          <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>برنامه باز نشد</h1>
          <p style={{ margin: '0 0 20px', color: '#48637A' }}>دوباره تلاش کنید.</p>
          <button
            type="button"
            onClick={reset}
            style={{ minHeight: 48, padding: '0 28px', border: 0, borderRadius: 14, background: '#0B2B45', color: '#fff', font: 'inherit', fontWeight: 600 }}
          >
            تلاش دوباره
          </button>
        </div>
      </body>
    </html>
  );
}
