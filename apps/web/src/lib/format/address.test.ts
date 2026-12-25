// Run: node --experimental-strip-types --test src/lib/format/address.test.ts
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@barrow/types') {
      return next(new URL('../../../../../packages/types/src/index.ts', import.meta.url).href, context);
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const { faAddress, fullAddress, shortAddress } = await import('./address.ts');

test('replaces Latin tehran (any case) with تهران and converts digits', () => {
  assert.equal(faAddress('منطقه ۱۱، tehran'), 'منطقه ۱۱، تهران');
  assert.equal(faAddress('منطقه 11، Tehran'), 'منطقه ۱۱، تهران');
  assert.equal(faAddress('TEHRAN'), 'تهران');
  assert.equal(faAddress('پلاک 21، خیابان انقلاب، tehran'), 'پلاک ۲۱، خیابان انقلاب، تهران');
});

test('does not mangle words containing tehran as a substring', () => {
  assert.equal(faAddress('tehranpars'), 'tehranpars');
  assert.equal(faAddress('tehrani'), 'tehrani');
});

test('handles empty and nullish inputs', () => {
  assert.equal(faAddress(null), '');
  assert.equal(faAddress(undefined), '');
  assert.equal(faAddress(''), '');
});

const FULL = 'تهران، منطقه ۵، فردوس، بلوار آیت الله کاشانی، کوچه گلستان، پلاک ۱۲';

test('fullAddress runs from large to small and repeats no part', () => {
  assert.equal(fullAddress('کوچه گلستان، پلاک ۱۲', FULL), FULL);
  assert.equal(fullAddress('کوچه گلستان، پلاک 12', 'تهران، منطقه ۵، فردوس، کوچه گلستان'), 'تهران، منطقه ۵، فردوس، کوچه گلستان، پلاک ۱۲');
  assert.equal(fullAddress('ارگ کریم خان', 'شیراز، منطقه ۸، خیابان زند، پلاک ۱۲'), 'شیراز، منطقه ۸، خیابان زند، پلاک ۱۲، ارگ کریم خان');
  assert.equal(fullAddress('مبدأ روی نقشه', ''), 'مبدأ روی نقشه');
  assert.equal(fullAddress('', null), '');
});

test('fullAddress turns an older small-to-large address around', () => {
  assert.equal(fullAddress('خیابان امام خمینی', 'خیابان امام خمینی، منطقه ۱۱، tehran'), 'تهران، منطقه ۱۱، خیابان امام خمینی');
  assert.equal(fullAddress('میدان آزادی', 'خیابان آزادی، منطقه ۹، تهران'), 'تهران، منطقه ۹، خیابان آزادی، میدان آزادی');
});

test('shortAddress keeps the last two parts after the city and district', () => {
  assert.equal(shortAddress(FULL), 'کوچه گلستان، پلاک ۱۲');
  assert.equal(shortAddress('تهران، منطقه ۵، فردوس، بلوار آیت الله کاشانی، کوچه گلستان'), 'بلوار آیت الله کاشانی، کوچه گلستان');
  assert.equal(shortAddress('تهران، منطقه ۶، نزدیک نانوایی بربری'), 'نزدیک نانوایی بربری');
  assert.equal(shortAddress('استان اصفهان، ابیانه، کوچه بالا'), 'ابیانه، کوچه بالا');
  assert.equal(shortAddress('شیراز، خیابان زند، پلاک 12'), 'خیابان زند، پلاک ۱۲');
});

test('shortAddress handles older and short addresses', () => {
  assert.equal(shortAddress('خیابان امام خمینی، منطقه ۱۱، تهران'), 'خیابان امام خمینی');
  assert.equal(shortAddress('پلاک 21، خیابان انقلاب، tehran'), 'خیابان انقلاب، پلاک ۲۱');
  assert.equal(shortAddress('ولیعصر، منطقه ۶، تهران'), 'ولیعصر');
  assert.equal(shortAddress('میدان آزادی'), 'میدان آزادی');
  assert.equal(shortAddress('منطقه ۱۱، تهران'), 'منطقه ۱۱، تهران');
  assert.equal(shortAddress('کوچه گلستان,پلاک 12'), 'کوچه گلستان، پلاک ۱۲');
  assert.equal(shortAddress(null), '');
});
