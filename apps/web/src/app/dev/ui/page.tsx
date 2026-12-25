import { notFound } from 'next/navigation';
import { Gallery } from './Gallery';

/** Component preview. Exists only where BARROW_ENV=staging. */
export const dynamic = 'force-dynamic';

export default function DevUiPage() {
  if (process.env.BARROW_ENV !== 'staging') notFound();
  return <Gallery />;
}
