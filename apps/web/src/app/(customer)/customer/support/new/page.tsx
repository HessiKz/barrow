'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { ListRow, Surface } from '@/components/ui/surface';
import { StickyAction } from '@/components/ui/sticky-action';
import { SmartphoneIcon } from '@/components/icons/v2';
import { toPersianDigits } from '@barrow/types';
import { apiFetch, errorMessage } from '@/lib/http/api';
import { TICKETS_KEY } from '@/components/account/support-api';
import styles from '../support.module.css';

const TITLE_MAX = 200;
const MESSAGE_MAX = 2000;

export default function NewTicketPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');

  const create = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string }>('/api/tickets', {
        json: { kind: 'support', title: title.trim(), message: message.trim() },
      }),
    onSuccess: (d) => {
      void qc.invalidateQueries({ queryKey: TICKETS_KEY });
      router.replace(`/customer/support/${d.id}`);
    },
  });

  const ready = title.trim().length > 0 && message.trim().length > 0 && !create.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) create.mutate();
  };

  return (
    <>
      <PageHeader title="تیکت جدید" backHref="/customer/support" />
      <div className={styles.body}>
        <form id="ticket-form" className={styles.form} onSubmit={submit} noValidate>
          <Field label="موضوع" hint={`حداکثر ${toPersianDigits(TITLE_MAX)} حرف`}>
            <Input
              value={title}
              maxLength={TITLE_MAX}
              placeholder="مثلاً: سفارشم دیر تحویل داده شد"
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="شرح مسئله" hint={`${toPersianDigits(message.length)} از ${toPersianDigits(MESSAGE_MAX)} حرف`}>
            <Textarea
              rows={6}
              maxLength={MESSAGE_MAX}
              value={message}
              placeholder="مشکل را با جزئیات بنویسید. شماره سفارش را هم اگر دارید ذکر کنید."
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          {create.isError ? (
            <p className={styles.formError} role="alert">
              {errorMessage(create.error)}
            </p>
          ) : null}
        </form>

        <Surface>
          <ListRow
            icon={<SmartphoneIcon size={23} />}
            title="می‌خواهید شماره موبایل را عوض کنید؟"
            subtitle="از بخش تغییر شماره درخواست بدهید"
            href="/customer/settings/phone"
          />
        </Surface>
      </div>

      <StickyAction aboveDock>
        <Button type="submit" form="ticket-form" size="lg" block loading={create.isPending} disabled={!ready}>
          ارسال تیکت
        </Button>
      </StickyAction>
    </>
  );
}
