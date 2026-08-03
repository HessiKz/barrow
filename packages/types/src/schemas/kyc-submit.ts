import { z } from 'zod';

export const kycSubmitSchema = z
  .object({
    fullName: z.string().trim().min(3, 'نام و نام خانوادگی را کامل وارد کنید'),
    tier: z.enum(['four_wheel', 'two_wheel', 'on_foot'] as const, {
      message: 'نوع فعالیت را انتخاب کنید',
    }),
    nationalIdNumber: z
      .string()
      .regex(/^\d{10}$/, 'کد ملی ۱۰ رقمی وارد کنید')
      .optional(),
    foreignNationalCode: z.string().trim().min(5, 'کد اتباع معتبر نیست').optional(),
    nationalIdPhotoUrl: z.string().min(1, 'تصویر کارت ملی الزامی است'),
    selfiePhotoUrl: z.string().min(1, 'عکس سلفی الزامی است'),
    livenessVideoUrl: z.string().optional(),
    termsAccepted: z.boolean().refine((v) => v === true, { message: 'پذیرش قوانین الزامی است' }),
  })
  .refine((v) => Boolean(v.nationalIdNumber || v.foreignNationalCode), {
    message: 'کد ملی یا کد اتباع الزامی است',
    path: ['nationalIdNumber'],
  });
