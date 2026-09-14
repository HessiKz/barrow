import { z } from 'zod';

export const guardianInputSchema = z.object({
  guardianFullName: z.string().trim().min(3, 'نام ولی یا سرپرست را کامل وارد کنید'),
  guardianNationalId: z.string().trim().optional(),
  guardianMobile: z.string().regex(/^09\d{9}$/, 'شماره موبایل ولی معتبر نیست'),
  otpVerified: z.boolean(),
  letterUrl: z.string().optional(),
});

export type GuardianInput = z.infer<typeof guardianInputSchema>;

export const kycSubmitSchema = z
  .object({
    fullName: z.string().trim().min(3, 'نام و نام خانوادگی را کامل وارد کنید'),
    tier: z.enum(['four_wheel', 'hand_cart', 'two_wheel', 'on_foot'] as const, {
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
    birthDate: z.string().min(1, 'تاریخ تولد الزامی است'),
    guardian: guardianInputSchema.optional(),
  })
  .refine((v) => Boolean(v.nationalIdNumber || v.foreignNationalCode), {
    message: 'کد ملی یا کد اتباع الزامی است',
    path: ['nationalIdNumber'],
  })
  .superRefine((v, ctx) => {
    const age = ageFromBirthDate(v.birthDate);
    if (age >= 0 && age < 15) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'ثبت‌نام برای افراد زیر ۱۵ سال امکان‌پذیر نیست', path: ['birthDate'] });
    }
    if (age >= 15 && age < 18) {
      if (!v.guardian || !v.guardian.otpVerified) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'تایید ولی یا سرپرست برای افراد زیر ۱۸ سال الزامی است', path: ['guardian'] });
      }
    }
  });

export function ageFromBirthDate(birthDate?: string): number {
  if (!birthDate) return -1;
  const bd = new Date(birthDate);
  if (Number.isNaN(bd.getTime())) return -1;
  const now = new Date();
  let age = now.getFullYear() - bd.getFullYear();
  const m = now.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < bd.getDate())) age--;
  return age;
}

export function isMinor(birthDate?: string): boolean {
  const age = ageFromBirthDate(birthDate);
  return age >= 15 && age < 18;
}
