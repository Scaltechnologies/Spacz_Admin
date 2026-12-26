import { z } from 'zod';
import type { Coupon, CouponInput } from './api';

/** Mirrors CouponViews.CouponRequest; the server checks everything again. */

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const COUNT = /^[1-9]\d{0,8}$/;
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const couponSchema = z
  .object({
    code: z.string().trim().regex(/^[A-Za-z0-9_-]{3,30}$/, "3 to 30 letters, digits, '_' or '-'"),
    title: z.string().trim().min(1, 'Title is required').max(120, 'At most 120 characters'),
    description: z.string().max(1000, 'At most 1000 characters'),
    discountType: z.enum(['PERCENTAGE', 'FIXED']),
    discountValue: z.string().trim().regex(MONEY, 'Enter an amount with at most 2 decimals'),
    maxDiscount: z.string().trim().regex(MONEY, 'Enter an amount with at most 2 decimals').or(z.literal('')),
    minBookingAmount: z.string().trim().regex(MONEY, 'Enter an amount with at most 2 decimals').or(z.literal('')),
    startsAt: z.string().regex(LOCAL, 'Choose when it starts'),
    expiresAt: z.string().regex(LOCAL, 'Choose when it ends'),
    totalUsageLimit: z.string().trim().regex(COUNT, 'Enter a whole number, or leave empty').or(z.literal('')),
    perUserLimit: z.string().trim().regex(COUNT, 'Enter a whole number, or leave empty').or(z.literal('')),
    applicablePlan: z.enum(['', 'DAILY', 'MONTHLY']),
    scope: z.enum(['ALL', 'SELECTED']),
    halls: z.array(z.object({ id: z.number(), name: z.string() })),
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const value = Number(v.discountValue);
    if (MONEY.test(v.discountValue) && value <= 0) ctx.addIssue({ code: 'custom', path: ['discountValue'], message: 'Must be more than 0' });
    if (v.discountType === 'PERCENTAGE' && value > 100) ctx.addIssue({ code: 'custom', path: ['discountValue'], message: 'At most 100%' });
    if (v.maxDiscount !== '' && Number(v.maxDiscount) <= 0) ctx.addIssue({ code: 'custom', path: ['maxDiscount'], message: 'Must be more than 0' });
    if (LOCAL.test(v.startsAt) && LOCAL.test(v.expiresAt) && v.expiresAt <= v.startsAt)
      ctx.addIssue({ code: 'custom', path: ['expiresAt'], message: 'Must be after the start' });
    if (v.scope === 'SELECTED' && !v.halls.length) ctx.addIssue({ code: 'custom', path: ['halls'], message: 'Choose at least one study hall' });
  });

export type CouponValues = z.infer<typeof couponSchema>;

/** The form works in IST, like every time shown in this console; the API takes UTC instants. */
export function istToInstant(local: string) {
  return new Date(`${local}:00+05:30`).toISOString();
}

export function instantToIst(iso: string) {
  return new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16);
}

export function emptyCoupon(now = new Date()): CouponValues {
  const start = instantToIst(now.toISOString());
  const end = `${instantToIst(new Date(now.getTime() + 30 * 86400_000).toISOString()).slice(0, 10)}T23:59`;
  return {
    code: '',
    title: '',
    description: '',
    discountType: 'PERCENTAGE',
    discountValue: '',
    maxDiscount: '',
    minBookingAmount: '',
    startsAt: start,
    expiresAt: end,
    totalUsageLimit: '',
    perUserLimit: '1',
    applicablePlan: '',
    scope: 'ALL',
    halls: [],
    active: true,
  };
}

const text = (n: number | null) => (n === null || n === undefined ? '' : String(n));

export function couponToForm(c: Coupon): CouponValues {
  return {
    code: c.code,
    title: c.title,
    description: c.description ?? '',
    discountType: c.discountType,
    discountValue: text(c.discountValue),
    maxDiscount: text(c.maxDiscount),
    minBookingAmount: c.minBookingAmount ? String(c.minBookingAmount) : '',
    startsAt: instantToIst(c.startsAt),
    expiresAt: instantToIst(c.expiresAt),
    totalUsageLimit: text(c.totalUsageLimit),
    perUserLimit: text(c.perUserLimit),
    applicablePlan: c.applicablePlan ?? '',
    scope: c.allHalls ? 'ALL' : 'SELECTED',
    halls: c.halls ?? [],
    active: c.active,
  };
}

const num = (s: string) => (s === '' ? null : Number(s));

export function formToInput(v: CouponValues): CouponInput {
  return {
    code: v.code.trim().toUpperCase(),
    title: v.title.trim(),
    description: v.description.trim() || null,
    discountType: v.discountType,
    discountValue: Number(v.discountValue),
    maxDiscount: v.discountType === 'PERCENTAGE' ? num(v.maxDiscount) : null,
    minBookingAmount: num(v.minBookingAmount),
    startsAt: istToInstant(v.startsAt),
    expiresAt: istToInstant(v.expiresAt),
    totalUsageLimit: num(v.totalUsageLimit),
    perUserLimit: num(v.perUserLimit),
    applicablePlan: v.applicablePlan || null,
    studyHallIds: v.scope === 'SELECTED' ? v.halls.map((h) => h.id) : [],
    active: v.active,
  };
}
