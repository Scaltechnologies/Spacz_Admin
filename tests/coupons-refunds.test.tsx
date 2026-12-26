import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server, apiError } from './msw/server';
import { API, booking, page } from './fixtures';
import { renderRoute, signInAsAdmin } from './render';
import CouponsPage from '@/features/coupons/CouponsPage';
import RefundsPage from '@/features/refunds/RefundsPage';
import BookingsPage from '@/features/bookings/BookingsPage';
import type { Coupon } from '@/features/coupons/api';
import type { Refund } from '@/features/refunds/api';
import { couponSchema, emptyCoupon, formToInput, instantToIst, istToInstant } from '@/features/coupons/form';
import { parseAmount } from '@/features/refunds/RefundDialogs';
import { toPolicy } from '@/features/refunds/RefundRulesSheet';
import { auditTone } from '@/lib/status';

beforeEach(() => server.use(http.get(`${API}/api/admin/offers`, () => HttpResponse.json(page([])))));

const coupon: Coupon = {
  id: 5,
  code: 'EXAM20',
  title: 'Exam season',
  description: null,
  discountType: 'PERCENTAGE',
  discountValue: 20,
  maxDiscount: 150,
  minBookingAmount: 0,
  startsAt: '2026-12-01T18:30:00Z',
  expiresAt: '2027-01-31T18:29:00Z',
  totalUsageLimit: 100,
  perUserLimit: 1,
  applicablePlan: null,
  allHalls: false,
  halls: [{ id: 3, name: 'Focus Hall' }],
  active: true,
  archived: false,
  state: 'ACTIVE',
  redeemedCount: 7,
  reservedCount: 1,
  uniqueUsers: 7,
  remainingUses: 92,
  totalDiscount: 640,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const refund: Refund = {
  id: 9,
  refundReference: 'RFD-9',
  status: 'REQUESTED',
  source: 'USER_REQUEST',
  bookingId: 1,
  bookingReference: 'BK-1',
  bookingStatus: 'CANCELLED',
  studyHallId: 3,
  studyHallName: 'Focus Hall',
  seatNumber: 'A1',
  startDate: '2027-01-01',
  endDate: '2027-01-05',
  bookingTotal: 400,
  discountAmount: 100,
  couponCode: 'EXAM20',
  couponDiscount: 100,
  bookedAt: '2026-12-01T00:00:00Z',
  cancelledAt: '2026-12-02T00:00:00Z',
  cancellationReason: null,
  userId: 88,
  studentName: 'Ravi',
  studentPhone: '+919876543210',
  studentEmail: null,
  vendorId: 2,
  vendorName: 'Focus',
  paymentId: 4,
  paymentStatus: 'SUCCESS',
  paymentMethod: 'ONLINE',
  gatewayPaymentId: 'pay_1',
  gatewayRefundId: null,
  paidAmount: 400,
  maxAmount: 400,
  amount: null,
  currency: 'INR',
  reason: 'Exam moved',
  adminNote: null,
  rejectionReason: null,
  failureReason: null,
  attemptCount: 0,
  requestedAt: '2026-12-02T01:00:00Z',
  completedAt: null,
  gatewayEnabled: true,
  history: [{ fromStatus: null, toStatus: 'REQUESTED', actorType: 'USER', actorId: 88, note: 'Asked for a refund', at: '2026-12-02T01:00:00Z' }],
};

const zero = { count: 0, amount: 0 };
const summary = (gatewayEnabled: boolean) => ({
  gatewayEnabled,
  byStatus: { REQUESTED: { count: 1, amount: 0 }, PENDING: zero, PROCESSING: zero, SUCCESSFUL: { count: 2, amount: 300 }, FAILED: zero, REJECTED: zero },
});

describe('Coupon form rules', () => {
  const valid = { ...emptyCoupon(), code: 'exam20', title: 'Exam', discountValue: '20' };

  it('converts IST input to UTC and back', () => {
    expect(istToInstant('2026-12-31T23:59')).toBe('2026-12-31T18:29:00.000Z');
    expect(instantToIst('2026-12-31T18:29:00Z')).toBe('2026-12-31T23:59');
  });

  it('sends empty limits as unlimited and drops the cap of a fixed discount', () => {
    const input = formToInput(couponSchema.parse({ ...valid, discountType: 'FIXED', discountValue: '50.5', maxDiscount: '10', perUserLimit: '' }));
    expect(input).toMatchObject({ code: 'EXAM20', discountValue: 50.5, maxDiscount: null, totalUsageLimit: null, perUserLimit: null, applicablePlan: null, studyHallIds: [] });
  });

  it.each([
    ['discountValue', { discountValue: '101' }],
    ['discountValue', { discountValue: '0' }],
    ['discountValue', { discountValue: '1.234' }],
    ['code', { code: 'a b' }],
    ['expiresAt', { startsAt: '2026-12-02T10:00', expiresAt: '2026-12-02T10:00' }],
    ['totalUsageLimit', { totalUsageLimit: '0' }],
    ['halls', { scope: 'SELECTED' as const, halls: [] }],
  ])('rejects a wrong %s', (field, patch) => {
    const r = couponSchema.safeParse({ ...valid, ...patch });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path[0])).toContain(field);
  });
});

describe('Coupons page', () => {
  it('creates a coupon and shows a taken code on its field', async () => {
    signInAsAdmin();
    const sent: Record<string, unknown>[] = [];
    server.use(
      http.get(`${API}/api/admin/coupons`, () => HttpResponse.json(page([]))),
      http.post(`${API}/api/admin/coupons`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        if (body.code === 'TAKEN') return apiError(409, 'COUPON_CODE_EXISTS', 'This code is already used');
        sent.push(body);
        return HttpResponse.json({ ...coupon, ...body }, { status: 201 });
      }),
    );
    renderRoute(<CouponsPage />, { path: '/coupons' });
    const user = userEvent.setup();
    expect(await screen.findByText('No coupons yet')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /new coupon/i })[0]);
    const sheet = await screen.findByRole('dialog');
    await user.type(within(sheet).getByLabelText(/^code/i), 'taken');
    await user.type(within(sheet).getByLabelText(/^title/i), 'New year');
    await user.type(within(sheet).getByLabelText(/^discount \(%\)/i), '15');
    await user.click(within(sheet).getByRole('button', { name: /create coupon/i }));
    expect(await within(sheet).findByText('This code is already used')).toBeInTheDocument();
    await user.clear(within(sheet).getByLabelText(/^code/i));
    await user.type(within(sheet).getByLabelText(/^code/i), 'ny15');
    await user.click(within(sheet).getByRole('button', { name: /create coupon/i }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ code: 'NY15', discountType: 'PERCENTAGE', discountValue: 15, perUserLimit: 1, studyHallIds: [], active: true });
  });

  it('shows usage and who redeemed it, deactivates and archives', async () => {
    signInAsAdmin();
    const calls: string[] = [];
    server.use(
      http.get(`${API}/api/admin/coupons`, () => HttpResponse.json(page([coupon]))),
      http.get(`${API}/api/admin/coupons/redemptions`, () =>
        HttpResponse.json(
          page([
            { id: 1, couponId: 5, couponCode: 'EXAM20', status: 'REDEEMED', bookingId: 1, bookingReference: 'BK-1', bookingStatus: 'CONFIRMED', studyHallId: 3, studyHallName: 'Focus Hall', userId: 88, studentName: 'Ravi', studentPhone: null, originalAmount: 500, discountAmount: 100, finalAmount: 400, reservedAt: '2026-12-02T00:00:00Z', redeemedAt: '2026-12-02T00:01:00Z', releasedAt: null, releaseReason: null },
          ]),
        ),
      ),
      http.get(`${API}/api/admin/coupons/5`, () => HttpResponse.json(coupon)),
      http.patch(`${API}/api/admin/coupons/5/active`, async ({ request }) => {
        calls.push(JSON.stringify(await request.json()));
        return HttpResponse.json({ ...coupon, active: false, state: 'INACTIVE' });
      }),
      http.delete(`${API}/api/admin/coupons/5`, () => {
        calls.push('DELETE');
        return HttpResponse.json({ ...coupon, archived: true });
      }),
    );
    renderRoute(<CouponsPage />, { path: '/coupons', route: '/coupons?open=5' });
    const user = userEvent.setup();
    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByText('7 of 100')).toBeInTheDocument();
    expect(within(sheet).getByText('92')).toBeInTheDocument();
    expect(await within(sheet).findByText('Ravi')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /^deactivate$/i }));
    await waitFor(() => expect(calls).toEqual(['{"active":false}']));
    await user.click(within(sheet).getByRole('button', { name: /^archive$/i }));
    await user.click(within(await screen.findByRole('dialog', { name: /archive exam20/i })).getByRole('button', { name: /^archive$/i }));
    await waitFor(() => expect(calls).toContain('DELETE'));
  });
});

describe('Refunds page', () => {
  const open = (r: Refund, gateway = true) => {
    signInAsAdmin();
    server.use(
      http.get(`${API}/api/admin/refunds`, () => HttpResponse.json(page([r]))),
      http.get(`${API}/api/admin/refunds/summary`, () => HttpResponse.json(summary(gateway))),
      http.get(`${API}/api/admin/refunds/9`, () => HttpResponse.json(r)),
    );
    renderRoute(<RefundsPage />, { path: '/refunds', route: '/refunds?open=9' });
    return userEvent.setup();
  };

  it('checks amounts', () => {
    expect(parseAmount('400', 400)).toEqual({ value: 400 });
    for (const bad of ['', '0', '-1', '1.234', '400.01', '1e2']) expect(parseAmount(bad, 400)).toHaveProperty('error');
  });

  it('approves a partial amount, never more than was paid', async () => {
    const sent: unknown[] = [];
    const user = open(refund);
    server.use(
      http.post(`${API}/api/admin/refunds/9/approve`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ ...refund, status: 'PENDING', amount: 150 });
      }),
    );
    const sheet = await screen.findByRole('dialog');
    await user.click(await within(sheet).findByRole('button', { name: /approve/i }));
    const dialog = await screen.findByRole('dialog', { name: /approve refund/i });
    await user.click(within(dialog).getByRole('button', { name: /approve refund/i }));
    expect(within(dialog).getByText(/enter an amount/i)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/amount to refund/i), '401');
    expect(within(dialog).getByText(/the amount paid/i)).toBeInTheDocument();
    expect(sent).toHaveLength(0);
    await user.clear(within(dialog).getByLabelText(/amount to refund/i));
    await user.type(within(dialog).getByLabelText(/amount to refund/i), '150');
    await user.click(within(dialog).getByRole('button', { name: /approve refund/i }));
    await waitFor(() => expect(sent).toEqual([{ amount: 150, note: null }]));
  });

  it('rejects only with a reason', async () => {
    const sent: unknown[] = [];
    const user = open(refund);
    server.use(
      http.post(`${API}/api/admin/refunds/9/reject`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ ...refund, status: 'REJECTED' });
      }),
    );
    await user.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /reject/i }));
    const dialog = await screen.findByRole('dialog', { name: /reject refund request/i });
    await user.click(within(dialog).getByRole('button', { name: /reject request/i }));
    expect(within(dialog).getByText('A reason is required')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/reason/i), 'Seat was used');
    await user.click(within(dialog).getByRole('button', { name: /reject request/i }));
    await waitFor(() => expect(sent).toEqual([{ reason: 'Seat was used' }]));
  });

  it('retries a failed refund after confirmation and says when refunds are switched off', async () => {
    let retried = 0;
    const user = open({ ...refund, status: 'FAILED', amount: 400, failureReason: 'Not enough balance' }, false);
    server.use(
      http.post(`${API}/api/admin/refunds/9/retry`, () => {
        retried++;
        return HttpResponse.json({ ...refund, status: 'PENDING', amount: 400 });
      }),
    );
    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByText('Not enough balance')).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /approve/i })).not.toBeInTheDocument();
    expect(await screen.findByText(/refunds are not being sent to razorpay/i)).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /retry refund/i }));
    await user.click(within(await screen.findByRole('dialog', { name: /retry this refund/i })).getByRole('button', { name: /retry refund/i }));
    await waitFor(() => expect(retried).toBe(1));
  });
});

describe('Booking drawer', () => {
  it('shows the coupon and starts a refund of a cancelled booking', async () => {
    signInAsAdmin();
    const sent: unknown[] = [];
    const b = { ...booking, id: 1, status: 'CANCELLED', couponCode: 'EXAM20', couponDiscount: 100 };
    server.use(
      http.get(`${API}/api/admin/bookings`, () => HttpResponse.json(page([b]))),
      http.get(`${API}/api/bookings/1`, () => HttpResponse.json(b)),
      http.get(`${API}/api/admin/bookings/1/payments`, () => HttpResponse.json([])),
      http.get(`${API}/api/admin/refunds/eligibility`, () => HttpResponse.json({ bookingId: 1, eligible: true, code: null, message: 'ok', maxAmount: 400, refund: null })),
      http.post(`${API}/api/admin/refunds`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ ...refund, source: 'ADMIN', status: 'PENDING' }, { status: 201 });
      }),
    );
    renderRoute(<BookingsPage />, { path: '/bookings', route: '/bookings?open=1' });
    const user = userEvent.setup();
    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByText('EXAM20')).toBeInTheDocument();
    await user.click(await within(sheet).findByRole('button', { name: /refund this booking/i }));
    const dialog = await screen.findByRole('dialog', { name: /refund this booking/i });
    await user.click(within(dialog).getByRole('button', { name: /full amount/i }));
    await user.type(within(dialog).getByLabelText(/reason/i), 'Hall closed');
    await user.click(within(dialog).getByRole('button', { name: /start refund/i }));
    await waitFor(() => expect(sent).toEqual([{ bookingId: 1, amount: 400, reason: 'Hall closed', outsideRules: false }]));
  });
});

describe('Cancellation and refund rules', () => {
  const rules = { studentCancellationEnabled: true, cancelMinNoticeHours: 0, refundRequestsEnabled: true, refundMinNoticeHours: 0, refundRequestWindowDays: null };
  const summary = { byStatus: {}, gatewayEnabled: false };

  it('checks every field', () => {
    const form = { cancel: true, cancelHours: '24', requests: false, refundHours: '48', windowDays: '' };
    expect(toPolicy(form)).toEqual({
      policy: { studentCancellationEnabled: true, cancelMinNoticeHours: 24, refundRequestsEnabled: false, refundMinNoticeHours: 48, refundRequestWindowDays: null },
    });
    for (const bad of [{ cancelHours: '' }, { cancelHours: '-1' }, { refundHours: '2161' }, { refundHours: '1.5' }, { windowDays: '0' }, { windowDays: 'x' }]) {
      expect(toPolicy({ ...form, ...bad })).toHaveProperty('errors.' + Object.keys(bad)[0]);
    }
  });

  it('shows the current rules and saves changed ones', async () => {
    signInAsAdmin();
    const saved: unknown[] = [];
    server.use(
      http.get(`${API}/api/admin/refunds`, () => HttpResponse.json(page([]))),
      http.get(`${API}/api/admin/refunds/summary`, () => HttpResponse.json(summary)),
      http.get(`${API}/api/admin/refunds/policy`, () => HttpResponse.json(rules)),
      http.put(`${API}/api/admin/refunds/policy`, async ({ request }) => {
        saved.push(await request.json());
        return HttpResponse.json(rules);
      }),
    );
    renderRoute(<RefundsPage />, { path: '/refunds', route: '/refunds' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /cancellation and refund rules/i }));
    const sheet = await screen.findByRole('dialog', { name: /cancellation and refund rules/i });
    const days = await within(sheet).findByLabelText(/days after cancelling/i);
    await user.type(days, '0');
    await user.click(within(sheet).getByRole('button', { name: /save rules/i }));
    expect(await within(sheet).findByText(/whole days from 1 to 365/i)).toBeInTheDocument();
    await user.clear(days);
    await user.type(days, '7');
    await user.click(within(sheet).getByRole('switch', { name: /cancel paid bookings/i }));
    await user.click(within(sheet).getByRole('button', { name: /save rules/i }));
    await waitFor(() => expect(saved).toEqual([{ ...rules, studentCancellationEnabled: false, refundRequestWindowDays: 7 }]));
  });

  it('refunds outside the rules only after the admin confirms the exception', async () => {
    signInAsAdmin();
    const sent: unknown[] = [];
    const b = { ...booking, id: 1, status: 'CANCELLED' };
    server.use(
      http.get(`${API}/api/admin/bookings`, () => HttpResponse.json(page([b]))),
      http.get(`${API}/api/bookings/1`, () => HttpResponse.json(b)),
      http.get(`${API}/api/admin/bookings/1/payments`, () => HttpResponse.json([])),
      http.get(`${API}/api/admin/refunds/eligibility`, () =>
        HttpResponse.json({ bookingId: 1, eligible: true, code: null, message: 'Cancelled too late.', maxAmount: 400, refund: null, outsideRules: true }),
      ),
      http.post(`${API}/api/admin/refunds`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ ...refund, source: 'ADMIN', status: 'PENDING' }, { status: 201 });
      }),
    );
    renderRoute(<BookingsPage />, { path: '/bookings', route: '/bookings?open=1' });
    const user = userEvent.setup();
    const sheet = await screen.findByRole('dialog');
    await user.click(await within(sheet).findByRole('button', { name: /refund this booking/i }));
    const dialog = await screen.findByRole('dialog', { name: /refund this booking/i });
    expect(within(dialog).getByText(/cancelled too late/i)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/amount to refund/i), '50');
    await user.type(within(dialog).getByLabelText(/^reason/i), 'Goodwill');
    await user.click(within(dialog).getByRole('button', { name: /start refund/i }));
    expect(await within(dialog).findByText(/confirm the exception/i)).toBeInTheDocument();
    expect(sent).toEqual([]);
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: /start refund/i }));
    await waitFor(() => expect(sent).toEqual([{ bookingId: 1, amount: 50, reason: 'Goodwill', outsideRules: true }]));
  });
});

it('allows coupons on top of an automatic offer only after a confirmation', async () => {
  signInAsAdmin();
  let allowed = false;
  const offer = () => ({ id: 3, title: 'Welcome', discountType: 'FLAT', discountValue: 30, maxDiscount: null, live: true, couponStackingAllowed: allowed });
  server.use(
    http.get(`${API}/api/admin/coupons`, () => HttpResponse.json(page([coupon]))),
    http.get(`${API}/api/admin/offers`, () => HttpResponse.json(page([offer()]))),
    http.patch(`${API}/api/admin/offers/3/coupon-stacking`, async ({ request }) => {
      allowed = ((await request.json()) as { allowed: boolean }).allowed;
      return HttpResponse.json(offer());
    }),
  );
  renderRoute(<CouponsPage />, { path: '/coupons', route: '/coupons' });
  const user = userEvent.setup();
  const toggle = await screen.findByRole('switch', { name: /welcome/i });
  expect(toggle).not.toBeChecked();
  await user.click(toggle);
  expect(allowed).toBe(false);
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /allow both/i }));
  await waitFor(() => expect(screen.getByRole('switch', { name: /welcome/i })).toBeChecked());
  await user.click(screen.getByRole('switch', { name: /welcome/i }));
  await waitFor(() => expect(allowed).toBe(false));
});

it('colours deactivation and archiving as negative audit actions', () => {
  expect(auditTone('COUPON_DEACTIVATED')).toBe('danger');
  expect(auditTone('COUPON_ACTIVATED')).toBe('success');
});
