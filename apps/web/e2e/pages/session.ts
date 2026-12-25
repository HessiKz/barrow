import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, type Browser, type BrowserContext } from '@playwright/test';
import { e2eBaseUrl } from '../base-url';

/**
 * Signed-in browser contexts for staging. Password sign-in is limited to 8 tries per phone in
 * 15 minutes, so one session per phone is saved and reused across tests and runs.
 */
export async function signedIn(browser: Browser, phone: string, role: 'customer' | 'courier'): Promise<BrowserContext> {
  const baseURL = e2eBaseUrl();
  const file = path.join(os.tmpdir(), `barrow-e2e-${role}-${phone}.json`);
  const options = {
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    serviceWorkers: 'block' as const,
    // Courier pages cover themselves with a prompt when location is blocked.
    ...(role === 'courier' ? { geolocation: { latitude: 35.7012, longitude: 51.3915 }, permissions: ['geolocation'] } : {}),
  };
  let ctx = await browser.newContext({ ...options, storageState: fs.existsSync(file) ? file : undefined });
  if (!(await ctx.request.get('/api/auth/me')).ok()) {
    await ctx.close();
    ctx = await browser.newContext(options);
    const res = await ctx.request.post('/api/auth/password-login', { data: { phone, password: 'Staging123', role } });
    expect(res.status(), `sign in ${phone}`).toBe(200);
    await ctx.storageState({ path: file });
  }
  // The dev server's floating badge sits over the bottom corner and takes taps meant for the page.
  await ctx.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal{display:none}';
      document.head.append(style);
    });
  });
  await ctx.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (route) => route.abort());
  return ctx;
}
