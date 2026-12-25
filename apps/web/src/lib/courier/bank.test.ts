import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cardDigits, cardError, formatCard, formatSheba, isLuhnValid, shebaError, shebaForApi } from './bank.ts';

describe('card number', () => {
  it('groups digits in fours and accepts Persian input', () => {
    assert.equal(formatCard('6037991234567893'), '۶۰۳۷ ۹۹۱۲ ۳۴۵۶ ۷۸۹۳');
    assert.equal(formatCard('۶۰۳۷۹۹۱۲۳۴۵۶۷۸۹۳'), '۶۰۳۷ ۹۹۱۲ ۳۴۵۶ ۷۸۹۳');
    assert.equal(cardDigits('6037-9912 3456 7893 00'), '6037991234567893');
  });

  it('asks for the missing digits while typing', () => {
    assert.equal(cardError('6037 9912'), 'شماره کارت ۱۶ رقم است؛ ۸ رقم دیگر مانده');
    assert.equal(cardError(''), 'شماره کارت را وارد کنید');
  });

  it('checks the Luhn digit', () => {
    assert.equal(isLuhnValid('6037991234567893'), true);
    assert.equal(cardError('6037991234567893'), null);
    assert.equal(cardError('6037991234567894'), 'شماره کارت درست نیست. آن را دوباره بررسی کنید');
  });
});

describe('sheba', () => {
  it('formats after IR and keeps the prefix while typing', () => {
    assert.equal(formatSheba('ir'), 'IR');
    assert.equal(formatSheba('820540102680020817909002'), 'IR ۸۲۰۵ ۴۰۱۰ ۲۶۸۰ ۰۲۰۸ ۱۷۹۰ ۹۰۰۲');
    assert.equal(formatSheba('IR820540102680020817909002'), 'IR ۸۲۰۵ ۴۰۱۰ ۲۶۸۰ ۰۲۰۸ ۱۷۹۰ ۹۰۰۲');
    assert.equal(formatSheba(''), '');
  });

  it('reports how many digits are missing', () => {
    assert.equal(shebaError('IR8205'), 'شبا ۲۴ رقم بعد از IR دارد؛ ۲۰ رقم دیگر مانده');
  });

  it('checks the ISO 13616 mod-97 digits', () => {
    assert.equal(shebaError('IR820540102680020817909002'), null);
    assert.equal(shebaError('IR820540102680020817909003'), 'شماره شبا درست نیست. آن را از اپ بانک خود کپی کنید');
  });

  it('sends IR plus digits to the API', () => {
    assert.equal(shebaForApi('IR 8205 4010 2680 0208 1790 9002'), 'IR820540102680020817909002');
  });
});
