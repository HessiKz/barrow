'use client';

import { PageTransition } from '@/components/motion/PageTransition';

export default function CourierTemplate({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
