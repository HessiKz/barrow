'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, toast } from '@/components/ui';
import { PageHeader } from '@/components/ui/page-header';
import { Surface } from '@/components/ui/surface';
import { DateText } from '@/components/ui/date-text';
import { ErrorState, EmptyState } from '@/components/ui/states';
import { SkeletonText } from '@/components/ui/skeleton';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { ME_QUERY_KEY, fetchMe, type Me } from '@/lib/auth/me';
import { persianDigits } from '@/lib/courier/jalali';
import styles from './terms.module.css';

type Terms = {
  id: string;
  version?: string;
  content?: string;
  publishedAt?: string | null;
  accepted?: boolean;
  acceptedAt?: string | null;
  acceptedVersion?: string | null;
};

// termsPending comes from /api/auth/me and is not in the shared Me type yet.
type MeWithTerms = Me & { termsPending?: boolean };

const TERMS_KEY = ['terms', 'courier'] as const;

export default function CourierTerms() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: TERMS_KEY,
    queryFn: () => apiFetch<Terms>('/api/terms?role=courier'),
    retry: (n, e) => !(isApiError(e) && e.status === 404) && n < 2,
  });
  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: fetchMe as () => Promise<MeWithTerms>, staleTime: 15_000 });
  const pending = Boolean(me.data?.termsPending);

  const accept = useMutation({
    mutationFn: (versionId: string) => apiFetch('/api/terms/accept', { json: { versionId } }),
    onSuccess: async () => {
      toast.success('پذیرش قوانین ثبت شد');
      await Promise.all([qc.invalidateQueries({ queryKey: TERMS_KEY }), qc.invalidateQueries({ queryKey: ME_QUERY_KEY })]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const t = q.data;
  const showAccept = Boolean(t && !t.accepted && pending);

  return (
    <>
      <PageHeader title="قوانین و شرایط سفیران" backHref="/courier/settings" />
      <div className={`${styles.body} ui-stagger`}>
        {q.isPending ? (
          <SkeletonText lines={8} />
        ) : isApiError(q.error) && q.error.status === 404 ? (
          <EmptyState title="هنوز قوانینی منتشر نشده است" description="هر زمان نسخهٔ جدید منتشر شود، همین‌جا نشان داده می‌شود." />
        ) : q.error || !t ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <>
            {t.accepted ? (
              <Surface padded className={styles.status}>
                <strong>شما این نسخه را پذیرفته‌اید</strong>
                {t.acceptedAt ? (
                  <span>
                    پذیرش در <DateText value={t.acceptedAt} mode="date" />
                  </span>
                ) : null}
              </Surface>
            ) : showAccept ? (
              <Surface padded tone="sky" className={styles.status}>
                <strong>نسخهٔ جدیدی منتشر شده است</strong>
                <span>
                  {t.acceptedVersion ? 'برای ادامهٔ کار با بارو، نسخهٔ جدید را بپذیرید.' : 'برای ادامهٔ کار با بارو، این نسخه را بپذیرید.'}
                </span>
                <Button size="lg" block loading={accept.isPending} onClick={() => accept.mutate(t.id)}>
                  می‌پذیرم
                </Button>
              </Surface>
            ) : null}

            <div className={styles.doc}>
              <div className={styles.meta}>
                {t.version ? <span>نسخهٔ {persianDigits(t.version)}</span> : null}
                {t.publishedAt ? (
                  <span>
                    منتشر شده در <DateText value={t.publishedAt} mode="date" />
                  </span>
                ) : null}
              </div>
              {(t.content ?? '')
                .split(/\n\s*\n/)
                .map((b) => b.trim())
                .filter(Boolean)
                .map((b, i) => (
                  <p key={i}>{b}</p>
                ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
