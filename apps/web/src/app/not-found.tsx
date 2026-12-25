import { EmptyCart } from '@/components/ui/states';
import { LinkButton } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="ui-fullstate" dir="rtl">
      <div className="ui-state ui-state--missing">
        <span className="ui-state-art" aria-hidden="true">
          <EmptyCart />
        </span>
        <h1>این صفحه پیدا نشد</h1>
        <p>نشانی را بررسی کنید یا از خانه ادامه دهید.</p>
        <div className="ui-state-action">
          <LinkButton href="/">رفتن به خانه</LinkButton>
        </div>
      </div>
    </div>
  );
}
