'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckIcon } from '@/components/icons/v2';
import { DateText } from '@/components/ui/date-text';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonText } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/surface';
import { StickyAction } from '@/components/ui/sticky-action';
import { toast } from '@/components/ui/toast';
import { ME_QUERY_KEY } from '@/lib/auth/me';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { toPersianDigits } from '@barrow/types';
import styles from './terms.module.css';

type Terms = {
  id: string;
  role: string;
  version: string;
  content: string;
  publishedAt?: string | null;
  /** Only for a signed-in reader. Undefined means a guest. */
  accepted?: boolean;
  acceptedAt?: string | null;
  /** The newest version of this role this person ever accepted. */
  acceptedVersion?: string | null;
};

const TERMS_KEY = ['terms', 'customer'] as const;

export default function TermsPage() {
  const qc = useQueryClient();
  const terms = useQuery({
    queryKey: TERMS_KEY,
    queryFn: () => apiFetch<Terms>('/api/terms?role=customer'),
    retry: (count, err) => !(isApiError(err) && err.status === 404) && count < 2,
  });
  const notPublished = isApiError(terms.error) && terms.error.status === 404;
  const data = terms.data;
  const signedIn = typeof data?.accepted === 'boolean';
  const pending = signedIn && !data?.accepted;

  const accept = useMutation({
    mutationFn: () => apiFetch('/api/terms/accept', { json: { versionId: data?.id } }),
    onSuccess: async () => {
      toast.success('قوانین پذیرفته شد');
      await Promise.all([
        qc.invalidateQueries({ queryKey: TERMS_KEY }),
        qc.invalidateQueries({ queryKey: ME_QUERY_KEY }),
      ]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader title="قوانین و شرایط" backHref="/customer/settings" />
      <div className={styles.body}>
        {terms.isPending ? <SkeletonText lines={8} /> : null}
        {notPublished ? (
          <EmptyState
            title="قوانین هنوز منتشر نشده است"
            description="متن قوانین بارو به‌زودی اینجا می‌آید. تا آن موقع می‌توانید از پشتیبانی بپرسید."
          />
        ) : null}
        {terms.isError && !notPublished ? <ErrorState error={terms.error} onRetry={() => void terms.refetch()} /> : null}

        {data ? (
          <>
            <p className={styles.meta}>
              نسخهٔ {toPersianDigits(data.version)}
              {data.publishedAt ? (
                <>
                  {' · '}منتشر شده در <DateText value={data.publishedAt} mode="date" />
                </>
              ) : null}
            </p>

            {signedIn && data.accepted ? (
              <p className={styles.accepted}>
                <CheckIcon size={18} />
                <span>
                  این نسخه را پذیرفته‌اید
                  {data.acceptedAt ? (
                    <>
                      {' · '}
                      <DateText value={data.acceptedAt} mode="date" />
                    </>
                  ) : null}
                </span>
              </p>
            ) : null}
            {pending && data.acceptedVersion ? (
              <p className={styles.note}>
                نسخهٔ جدیدی منتشر شده است. قبلاً نسخهٔ {toPersianDigits(data.acceptedVersion)} را پذیرفته بودید.
              </p>
            ) : null}

            <Surface padded>
              <p className={styles.text}>{data.content}</p>
            </Surface>
          </>
        ) : null}
      </div>

      {pending ? (
        <StickyAction aboveDock>
          <Button size="lg" block loading={accept.isPending} onClick={() => accept.mutate()}>
            می‌پذیرم
          </Button>
        </StickyAction>
      ) : null}
    </>
  );
}
