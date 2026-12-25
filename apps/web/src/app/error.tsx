'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/ui/states';
import { LinkButton } from '@/components/ui/button';

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="ui-fullstate" dir="rtl">
      <ErrorState
        title="این صفحه باز نشد"
        error={error}
        description="دوباره تلاش کنید. اگر باز هم نشد، به خانه برگردید."
        onRetry={reset}
        action={
          <LinkButton href="/" variant="ghost">
            خانه
          </LinkButton>
        }
      />
    </div>
  );
}
