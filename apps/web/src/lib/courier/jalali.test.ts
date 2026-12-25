import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  completedYears,
  gregorianToJalali,
  isJalaliLeap,
  isValidJalali,
  isoFromJalali,
  jalaliFromIso,
  jalaliMonthGrid,
  jalaliMonthLength,
  jalaliWeekdayIndex,
  latinDigits,
  parseTypedJalali,
  persianDigits,
  tehranToday,
} from './jalali.ts';

describe('Jalali leap years and month lengths', () => {
  it('finds the leap years used by the calendar', () => {
    assert.equal(isJalaliLeap(1399), true);
    assert.equal(isJalaliLeap(1403), true);
    assert.equal(isJalaliLeap(1404), false);
    assert.equal(isJalaliLeap(1408), true);
  });

  it('gives six 31-day months, five 30-day months and Esfand 29 or 30', () => {
    const lengths = Array.from({ length: 12 }, (_, i) => jalaliMonthLength(1404, i + 1));
    assert.deepEqual(lengths.slice(0, 6), [31, 31, 31, 31, 31, 31]);
    assert.deepEqual(lengths.slice(6, 11), [30, 30, 30, 30, 30]);
    assert.equal(lengths[11], 29);
    assert.equal(jalaliMonthLength(1403, 12), 30);
  });

  it('rejects Esfand 30 in a common year and Shahrivar 31', () => {
    assert.equal(isValidJalali(1404, 12, 30), false);
    assert.equal(isValidJalali(1403, 12, 30), true);
    assert.equal(isValidJalali(1404, 6, 31), true);
    assert.equal(isValidJalali(1404, 6, 32), false);
    assert.equal(isValidJalali(1404, 13, 1), false);
    assert.equal(isValidJalali(1404, 1, 0), false);
  });
});

describe('Jalali and Gregorian conversion', () => {
  it('matches known Nowruz dates', () => {
    assert.deepEqual(gregorianToJalali(2024, 3, 20), { jy: 1403, jm: 1, jd: 1 });
    assert.deepEqual(gregorianToJalali(2025, 3, 21), { jy: 1404, jm: 1, jd: 1 });
    assert.deepEqual(gregorianToJalali(2025, 3, 20), { jy: 1403, jm: 12, jd: 30 });
  });

  it('converts Jalali to an ISO Gregorian date and back', () => {
    assert.equal(isoFromJalali(1370, 5, 12), '1991-08-03');
    assert.deepEqual(jalaliFromIso('1991-08-03'), { jy: 1370, jm: 5, jd: 12 });
  });

  it('returns null for a date that does not exist', () => {
    assert.equal(isoFromJalali(1404, 12, 30), null);
    assert.equal(jalaliFromIso('2024-02-30'), null);
  });
});

describe('calendar grid', () => {
  it('starts Saturday-first and pads to whole weeks', () => {
    // 1 Farvardin 1404 is Friday 21 March 2025 (index 6 when Saturday = 0).
    assert.equal(jalaliWeekdayIndex({ jy: 1404, jm: 1, jd: 1 }), 6);
    const cells = jalaliMonthGrid(1404, 1);
    assert.equal(cells.length % 7, 0);
    assert.equal(cells.slice(0, 6).every((c) => c === null), true);
    assert.equal(cells[6], 1);
    assert.equal(cells.filter((c) => c !== null).length, 31);
  });

  it('shows 29 days in Esfand of a common year', () => {
    const days = jalaliMonthGrid(1404, 12).filter((c) => c !== null);
    assert.equal(days.length, 29);
  });
});

describe('typed input and digits', () => {
  it('reads Persian, Latin and mixed separators', () => {
    assert.deepEqual(parseTypedJalali('1370/05/12'), { jy: 1370, jm: 5, jd: 12 });
    assert.deepEqual(parseTypedJalali('۱۳۷۰-۵-۱۲'), { jy: 1370, jm: 5, jd: 12 });
    assert.deepEqual(parseTypedJalali('1370 5 12'), { jy: 1370, jm: 5, jd: 12 });
  });

  it('refuses partial or impossible text', () => {
    assert.equal(parseTypedJalali('1370/05'), null);
    assert.equal(parseTypedJalali('70/05/12'), null);
    assert.equal(parseTypedJalali('1404/12/30'), null);
    assert.equal(parseTypedJalali('abc'), null);
  });

  it('converts digits both ways', () => {
    assert.equal(persianDigits('1370-05'), '۱۳۷۰-۰۵');
    assert.equal(latinDigits('۱۳۷۰-۰۵'), '1370-05');
  });
});

describe('age', () => {
  it('counts completed years on the birthday, not before', () => {
    const birth = { gy: 2010, gm: 6, gd: 15 };
    assert.equal(completedYears(birth, { gy: 2026, gm: 6, gd: 14 }), 15);
    assert.equal(completedYears(birth, { gy: 2026, gm: 6, gd: 15 }), 16);
  });

  it('uses the Tehran calendar day', () => {
    // 2026-12-22 21:00 UTC is already 23 December in Tehran (UTC+3:30).
    assert.deepEqual(tehranToday(new Date('2026-12-22T21:00:00Z')), { gy: 2026, gm: 12, gd: 23 });
    assert.deepEqual(tehranToday(new Date('2026-12-22T19:00:00Z')), { gy: 2026, gm: 12, gd: 22 });
  });
});
