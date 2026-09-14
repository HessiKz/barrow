import { test, expect, devices } from '@playwright/test';

test.use({
  ...devices['Desktop Chrome'],
  geolocation: { latitude: 35.6892, longitude: 51.389 },
  permissions: ['camera', 'microphone', 'geolocation'],
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
});

test.describe('KYC liveness playback', () => {
  test.setTimeout(90_000);

  test('review player is a recorded blob, not the live camera', async ({ page }) => {
    await page.goto('/courier-login');
    await page.getByPlaceholder(/۰۹/).fill('09120000001');
    await page.getByRole('button', { name: /ارسال کد/ }).click();
    await expect(page.getByRole('heading', { name: /کد تأیید/ })).toBeVisible({ timeout: 10_000 });
    for (let i = 1; i <= 6; i++) {
      await page.getByRole('textbox', { name: `رقم ${i}` }).fill('1');
    }
    await page.getByRole('button', { name: /تأیید و ورود/ }).click();
    await page.waitForTimeout(800);

    await page.addInitScript(() => {
      sessionStorage.setItem(
        'barrow.courier.kyc.draft',
        JSON.stringify({
          fullName: 'آزمایش پخش',
          nationalIdNumber: '0010000008',
          foreignNationalCode: '',
          tier: 'on_foot',
        }),
      );
    });

    await page.goto('/courier/register/documents');
    const geoRetry = page.getByRole('button', { name: 'درخواست دوباره دسترسی' });
    if (await geoRetry.isVisible().catch(() => false)) {
      await geoRetry.click();
    }
    await expect(page.getByRole('heading', { name: 'ویدیوی احراز هویت' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'شروع ضبط مربعی' }).click();

    const live = page.locator('video.bx-cam-live');
    await expect(live).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => live.evaluate((el: HTMLVideoElement) => el.videoWidth > 0)).toBe(true);

    await page.locator('.bx-cam-shutter').click();
    await expect(page.locator('.bx-cam-shutter.is-rec')).toBeVisible({ timeout: 8_000 });
    await expect(page.getByText('پایان ضبط')).toBeVisible({ timeout: 20_000 });
    await page.getByText('پایان ضبط').click();

    const playback = page.locator('video.bx-cam-playback');
    await expect(playback).toBeVisible({ timeout: 15_000 });
    await expect(live).toBeHidden();

    const info = await playback.evaluate(async (el: HTMLVideoElement) => {
      if (el.readyState < 1) {
        await new Promise<void>((resolve, reject) => {
          const t = window.setTimeout(() => reject(new Error('metadata timeout')), 8000);
          el.onloadedmetadata = () => {
            window.clearTimeout(t);
            resolve();
          };
          el.onerror = () => {
            window.clearTimeout(t);
            reject(new Error('playback error'));
          };
        });
      }
      return {
        hasSrcObject: el.srcObject != null,
        src: el.currentSrc || el.src,
        duration: el.duration,
        errorCode: el.error?.code ?? 0,
      };
    });

    expect(info.hasSrcObject).toBe(false);
    expect(info.src).toMatch(/^blob:/);
    expect(info.errorCode).toBe(0);
    expect(Number.isFinite(info.duration) ? info.duration : 99).toBeGreaterThan(8);
  });
});
