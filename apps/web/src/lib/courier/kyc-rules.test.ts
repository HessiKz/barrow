import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ageBandOf, guardianPhoneError, normalizeMobile, submitFailure } from './kyc-rules.ts';

const today = { gy: 2026, gm: 12, gd: 23 };

describe('age bands', () => {
  it('blocks under 15 and sends 15 to 17 to guardian consent', () => {
    assert.equal(ageBandOf('2011-12-24', today).band, 'blocked');
    assert.equal(ageBandOf('2011-12-23', today).band, 'minor');
    assert.equal(ageBandOf('2008-12-23', today).band, 'adult');
    assert.equal(ageBandOf('2008-12-24', today).band, 'minor');
  });

  it('rejects impossible or very old birth dates', () => {
    assert.equal(ageBandOf('', today).band, 'unknown');
    assert.equal(ageBandOf('1930-01-01', today).band, 'too_old');
  });
});

describe('guardian mobile', () => {
  it('normalises common forms', () => {
    assert.equal(normalizeMobile('+98 912 345 6789'), '09123456789');
    assert.equal(normalizeMobile('9123456789'), '09123456789');
    assert.equal(normalizeMobile('0812'), null);
  });

  it('refuses the courier own number', () => {
    assert.equal(guardianPhoneError('09123456789', '09123456789'), 'شماره سرپرست باید شماره‌ای جدا از شماره خودتان باشد');
    assert.equal(guardianPhoneError('09123456789', '09000000021'), null);
  });
});

describe('submit failures', () => {
  it('maps each API code to the step that fixes it', () => {
    assert.equal(submitFailure('guardian_otp_required', '').next, 'guardian');
    assert.equal(submitFailure('birth_date_required', '').next, 'identity');
    assert.equal(submitFailure('kyc_retry_limit', '').next, 'support');
  });

  it('reads the Persian message when there is no code', () => {
    assert.equal(submitFailure(undefined, 'فایل رضایت‌نامه نامعتبر است. دوباره بارگذاری کنید').next, 'guardian');
    assert.equal(submitFailure(undefined, 'مدارک هویتی، تصویر کاربری، ویدئوی احراز و در صورت نیاز عکس وسیله نقلیه الزامی است').next, 'documents');
    assert.equal(submitFailure(undefined, 'ثبت نهایی انجام نشد').next, 'stay');
  });
});
