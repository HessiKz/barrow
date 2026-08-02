import { z } from 'zod';

export const orderCreateSchema = z.object({
  tier: z.enum(['four_wheel', 'two_wheel', 'on_foot'] as const, {
    message: 'نوع پیک را انتخاب کنید',
  }),
  originLat: z.number().min(-90).max(90),
  originLng: z.number().min(-180).max(180),
  destLat: z.number().min(-90).max(90),
  destLng: z.number().min(-180).max(180),
  parcelDescription: z
    .string()
    .min(1, 'توضیحات محموله الزامی است')
    .max(500, 'حداکثر ۵۰۰ کاراکتر'),
  declaredWeightKg: z
    .number()
    .min(0.1, 'حداقل وزن ۰٫۱ کیلوگرم')
    .max(100, 'حداکثر ۱۰۰ کیلوگرم'),
});
