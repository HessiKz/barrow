'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';

export default function LandingPage() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setLoaded(true); }, []);

  return (
    <div style={{
      minHeight: '100vh',
      background: '#FAF6EC',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      fontFamily: 'Vazirmatn, sans-serif',
      overflow: 'hidden',
    }}>
      {/* Animated logo */}
      <div style={{
        opacity: loaded ? 1 : 0,
        transform: loaded ? 'translateY(0)' : 'translateY(20px)',
        transition: 'all 0.8s cubic-bezier(0.16, 1, 0.3, 1)',
        marginBottom: 16,
      }}>
        <Logo size={72} />
      </div>

      {/* Brand name */}
      <div style={{
        opacity: loaded ? 1 : 0,
        transform: loaded ? 'translateY(0)' : 'translateY(20px)',
        transition: 'all 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.2s',
      }}>
        <h1 style={{
          fontSize: '2.8rem',
          fontWeight: 900,
          color: '#C8862E',
          letterSpacing: '-0.03em',
          margin: 0,
        }}>بارو</h1>
        <p style={{
          fontSize: '0.9rem',
          color: '#7A6E54',
          textAlign: 'center',
          marginTop: 4,
          fontWeight: 600,
        }}>باربری پیاده — تهران</p>
      </div>

      {/* Tagline */}
      <div style={{
        opacity: loaded ? 1 : 0,
        transform: loaded ? 'translateY(0)' : 'translateY(20px)',
        transition: 'all 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.4s',
        textAlign: 'center',
        maxWidth: 280,
        margin: '32px 0 48px',
        lineHeight: 1.6,
        fontSize: '0.95rem',
        color: '#4A3F2E',
      }}>
        سفارش باربری با پیک‌های پیاده، دوچرخ و گاری در تهران
      </div>

      {/* CTA buttons */}
      <div style={{
        opacity: loaded ? 1 : 0,
        transform: loaded ? 'translateY(0)' : 'translateY(20px)',
        transition: 'all 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.6s',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        width: '100%',
        maxWidth: 280,
      }}>
        <Link href="/login" style={{
          display: 'block',
          width: '100%',
          padding: '16px 24px',
          background: '#C8862E',
          color: '#FDFCF8',
          fontSize: '1rem',
          fontWeight: 700,
          border: 'none',
          borderRadius: 8,
          textAlign: 'center',
          textDecoration: 'none',
        }}>
          ورود مشتریان
        </Link>
        <Link href="/courier-login" style={{
          display: 'block',
          width: '100%',
          padding: '14px 24px',
          background: '#FDFCF8',
          color: '#2C2418',
          fontSize: '0.95rem',
          fontWeight: 700,
          border: '1px solid #C8862E',
          borderRadius: 8,
          textAlign: 'center',
          textDecoration: 'none',
        }}>
          ورود پیکان
        </Link>
      </div>

      {/* Animated background shapes */}
      <div style={{
        position: 'fixed',
        bottom: -60,
        right: -60,
        width: 200,
        height: 200,
        borderRadius: '50%',
        background: '#EDE3C4',
        opacity: loaded ? 0.6 : 0,
        transform: loaded ? 'scale(1)' : 'scale(0.5)',
        transition: 'all 1.2s cubic-bezier(0.16, 1, 0.3, 1) 0.3s',
      }} />
      <div style={{
        position: 'fixed',
        top: -80,
        left: -80,
        width: 280,
        height: 280,
        borderRadius: '50%',
        background: '#EFE8D4',
        opacity: loaded ? 0.4 : 0,
        transform: loaded ? 'scale(1)' : 'scale(0.5)',
        transition: 'all 1.5s cubic-bezier(0.16, 1, 0.3, 1) 0.5s',
      }} />
    </div>
  );
}
