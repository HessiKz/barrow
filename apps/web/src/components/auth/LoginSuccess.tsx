import { SuccessCheck } from '@/components/ui/success-check';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import styles from './login-success.module.css';

/** How long the welcome stays up. The next page's data loads behind it. */
export const LOGIN_SUCCESS_MS = 1250;

/**
 * Signed in: the sky rises from the button, the ring and check are drawn, and the
 * vehicle drives off. On a page it then folds into the next page's sky (choreography.css).
 */
export function LoginSuccess({ courier, modal }: { courier: boolean; modal: boolean }) {
  return (
    <div
      className={styles.cover}
      data-login-success={modal ? 'modal' : 'page'}
      role="status"
      aria-live="polite"
    >
      <div className={styles.center}>
        <SuccessCheck size={modal ? 104 : 128} onField label="ورود انجام شد" />
        <p className={styles.title}>خوش آمدید</p>
        <p className={styles.sub}>{courier ? 'آمادهٔ سفر بعدی' : 'بار بعدی را کجا ببریم؟'}</p>
      </div>
      <div className={styles.road} aria-hidden="true">
        <span className={styles.vehicle}>
          <VehicleIcon tier={courier ? 'dolly' : 'four_wheel'} tone="sky" size={76} state="moving" />
        </span>
      </div>
    </div>
  );
}
