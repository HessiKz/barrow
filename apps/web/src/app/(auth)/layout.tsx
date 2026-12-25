import { ConnectionNotice } from '@/components/layouts/ConnectionNotice';
import styles from './auth-layout.module.css';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.main} dir="rtl">
      <ConnectionNotice />
      <section className={styles.card}>{children}</section>
    </main>
  );
}
