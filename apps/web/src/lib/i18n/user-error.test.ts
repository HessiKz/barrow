import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SERVICE_UNAVAILABLE_FA, userErrorFa } from './user-error.ts';

describe('userErrorFa', () => {
  it('keeps Persian messages', () => {
    assert.equal(userErrorFa('شماره موبایل معتبر نیست'), 'شماره موبایل معتبر نیست');
  });

  it('translates login and OTP English errors', () => {
    assert.equal(userErrorFa('Service unavailable'), SERVICE_UNAVAILABLE_FA);
    assert.equal(userErrorFa('invalid request'), 'درخواست نامعتبر است');
    assert.equal(userErrorFa('invalid phone number'), 'شماره موبایل معتبر نیست');
    assert.equal(userErrorFa('too many requests'), 'دفعات ارسال کد بیش از حد است. کمی بعد دوباره تلاش کنید');
    assert.equal(userErrorFa('wrong code'), 'کد تأیید نادرست است');
    assert.equal(userErrorFa('code expired'), 'کد منقضی شده. دوباره ارسال کنید');
    assert.equal(userErrorFa('no pending code'), 'ابتدا کد تأیید را درخواست کنید');
    assert.equal(userErrorFa('max attempts'), 'تعداد تلاش بیش از حد است. کمی بعد دوباره تلاش کنید');
    assert.equal(userErrorFa('method not allowed'), 'این درخواست مجاز نیست');
  });
});
