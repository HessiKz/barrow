'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/lib/motion/navigation';
import { apiFetch, errorMessage, isApiError } from '@/lib/http/api';
import { SkyField } from '@/components/ui/sky-field';
import { StickyAction } from '@/components/ui/sticky-action';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { StepNotice } from '@/components/courier/CourierRegisterShell';
import { persianDigits } from '@/lib/courier/jalali';
import styles from './new.module.css';

const MAX_MESSAGE = 2000;

export default function CourierNewTicket() {
  const router = useRouter();
  const qc = useQueryClient();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [touched, setTouched] = useState(false);

  const subjectOk = subject.trim().length >= 3;
  const messageOk = message.trim().length > 0 && message.trim().length <= MAX_MESSAGE;

  const create = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string }>('/api/tickets', {
        json: { kind: 'support', subject: subject.trim(), message: message.trim() },
      }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ['tickets'] });
      router.replace(`/courier/support/${res.id}`);
    },
  });

  const submit = () => {
    setTouched(true);
    if (!subjectOk || !messageOk || create.isPending) return;
    create.mutate();
  };

  const failure = create.error ? errorMessage(create.error) : '';
  const tooMany = isApiError(create.error) && create.error.status === 429;

  return (
    <>
      <SkyField barTitle="تیکت جدید" backHref="/courier/support" height={68} />
      <form
        className={styles.body}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className={styles.lead}>موضوع و متن پیام را کامل بنویسید تا پشتیبانی سریع‌تر پاسخ دهد.</p>
        <Field label="موضوع" error={touched && !subjectOk ? 'موضوع را حداقل در سه حرف بنویسید' : undefined}>
          <Input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field
          label="متن پیام"
          error={touched && !messageOk ? 'متن پیام را بنویسید' : undefined}
          hint={`${persianDigits(message.length)} از ${persianDigits(MAX_MESSAGE)} نویسه`}
        >
          <Textarea rows={6} maxLength={MAX_MESSAGE} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        {failure ? (
          <StepNotice>
            {tooMany ? `${failure}. ابتدا تیکت‌های باز قبلی را بررسی کنید.` : failure}
          </StepNotice>
        ) : null}
        <StickyAction aboveDock className={styles.action}>
          <Button type="submit" size="lg" block loading={create.isPending} disabled={create.isPending}>
            ارسال تیکت
          </Button>
        </StickyAction>
      </form>
    </>
  );
}
