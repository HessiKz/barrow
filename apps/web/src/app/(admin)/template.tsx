'use client';

import { PageTransition } from '@/components/admin/legacy/PageTransition';

export default function AdminTemplate({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
