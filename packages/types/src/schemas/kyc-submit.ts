import { z } from 'zod';

export const kycSubmitSchema = z.object({
  tier: z.enum(['four_wheel', 'two_wheel', 'on_foot'] as const, {
    message: 'نوع پیک را انتخاب کنید',
  }),
  nationalIdNumber: z
    .string()
    .regex(/^\d{10}$/, 'کد ملی ۱۰ رقمی وارد کنید')
    .optional(),
  foreignNationalCode: z.string().optional(),
  nationalIdPhotoUrl: z.string().min(1, 'تصویر کارت ملی الزامی است'),
  selfiePhotoUrl: z.string().min(1, 'عکس سلفی الزامی است'),
});
