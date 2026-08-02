import { z } from 'zod';

export const phoneSchema = z
  .string()
  .regex(/^09\d{9}$/, { message: 'شماره موبایل معتبر نیست' });
