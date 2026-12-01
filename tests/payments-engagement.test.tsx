import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server, apiError } from './msw/server';
import { API, booking, page } from './fixtures';
import { renderRoute, signInAsAdmin } from './render';
import BookingsPage from '@/features/bookings/BookingsPage';
import TransactionsPage from '@/features/transactions/TransactionsPage';
import WithdrawalsPage from '@/features/withdrawals/WithdrawalsPage';
import PaymentSettingsPage from '@/features/account/PaymentSettingsPage';
import OffersPage from '@/features/engagement/OffersPage';
import { fetchAllTransactions } from '@/features/payments/api';
import { mediaUrl } from '@/lib/media';
import { API_BASE_URL } from '@/lib/api/client';
import type { AdminWithdrawal, Transaction, TransactionSummary } from '@/lib/api/types';

const tx = (id: number, over: Partial<Transaction> = {}): Transaction => ({
  id,
  transactionReference: `TXN-${id}`,
  type: 'PAYMENT',
  status: 'SUCCESS',
  paymentId: 70 + id,
  bookingId: 900,
  bookingReference: 'SPZ-7Q4K2M',
  userId: 7,
  vendorId: 42,
  studyHallId: 5,
  paymentMethod: 'ONLINE',
  amount: 1500,
  currency: 'INR',
  gatewayProvider: 'razorpay',
  gatewayOrderId: 'order_1',
  gatewayPaymentId: 'pay_1',
  gatewayRefundId: null,
  collectedByVendorId: null,
  description: 'Booking SPZ-7Q4K2M',
  occurredAt: '2026-11-20T10:00:00Z',
  completedAt: '2026-11-20T10:00:05Z',
  ...over,
});

const summary: TransactionSummary = {
  from: null,
  to: null,
  currency: 'INR',
  paymentCount: 2,
  collected: 3000,
  refundCount: 1,
  refunded: 500,
  refundPending: 0,
  net: 2500,
  collectedByMethod: { ONLINE: 1500, PAY_AT_HALL: 1500 },
};

const withdrawal: AdminWithdrawal = {
  id: 3,
  reference: 'WD-0003',
  vendorId: 42,
  vendorBusinessName: 'Sunrise Study Hub',
  vendorPhone: '+919000000042',
  amount: 4200,
  currency: 'INR',
  status: 'PENDING',
  payoutMethod: 'BANK_ACCOUNT',
  upiId: null,
  accountHolderName: 'Anil Kumar',
  accountNumber: '123456789012',
  ifscCode: 'HDFC0001234',
  bankName: 'HDFC Bank',
  vendorNote: null,
  adminNote: null,
  rejectionReason: null,
  payoutReference: null,
  processedByAdminId: null,
  requestedAt: '2026-11-21T09:00:00Z',
  processingAt: null,
  paidAt: null,
  rejectedAt: null,
  cancelledAt: null,
};

describe('Booking drawer', () => {
  it('shows the student name and price breakdown, and confirms a pending booking only with a reason', async () => {
    signInAsAdmin();
    const pending = { ...booking, status: 'PENDING' as const, confirmedAt: null, holdExpiresAt: '2099-01-01T00:00:00Z', baseAmount: 5500, discountAmount: 500, offerTitle: 'Diwali 10%' };
    let confirmBody: unknown = null;
    server.use(
      http.get(`${API}/api/admin/bookings`, () => HttpResponse.json(page([pending]))),
      http.get(`${API}/api/admin/users/summaries`, () => HttpResponse.json([{ userId: 7, firstName: 'Ravi', lastName: 'Teja', email: null, phone: '+919876543210', city: null }])),
      http.post(`${API}/api/bookings/900/confirm`, async ({ request }) => {
        confirmBody = await request.json();
        return HttpResponse.json({ ...pending, status: 'CONFIRMED', confirmedAt: '2026-11-24T10:00:00Z' });
      }),
    );
    renderRoute(<BookingsPage />, { path: '/bookings', route: '/bookings?open=900' });
    const user = userEvent.setup();
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Ravi Teja')).toBeInTheDocument();
    expect(within(drawer).getByText('Diwali 10%')).toBeInTheDocument();
    expect(within(drawer).getByText('−₹500.00')).toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: /confirm manually/i }));
    const dialog = await screen.findByRole('dialog', { name: /confirm spz-7q4k2m manually/i });
    await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));
    expect(await within(dialog).findByText(/say why/i)).toBeInTheDocument();
    expect(confirmBody).toBeNull();

    await user.type(within(dialog).getByLabelText(/reason/i), 'Paid cash at the counter');
    await user.click(within(dialog).getByRole('button', { name: /confirm booking/i }));
    await waitFor(() => expect(confirmBody).toEqual({ reason: 'Paid cash at the counter' }));
  });

  it('falls back to the account ID when the names endpoint is missing (older backend)', async () => {
    signInAsAdmin();
    server.use(
      http.get(`${API}/api/admin/bookings`, () => HttpResponse.json(page([booking]))),
      http.get(`${API}/api/admin/users/summaries`, () => apiError(404, 'NOT_FOUND', 'No static resource')),
    );
    renderRoute(<BookingsPage />, { path: '/bookings' });
    expect(await screen.findAllByText('#7')).not.toHaveLength(0);
  });
});

describe('Transactions', () => {
  it('shows ledger totals, sends filters, and opens the payment audit trail', async () => {
    signInAsAdmin();
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/api/admin/transactions/summary`, () => HttpResponse.json(summary)),
      http.get(`${API}/api/admin/transactions`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return HttpResponse.json(page([tx(1), tx(2, { type: 'REFUND', amount: 500, transactionReference: 'TXN-2' })]));
      }),
      http.get(`${API}/api/admin/payments/71/audit-events`, () =>
        HttpResponse.json([{ id: 1, paymentId: 71, actorType: 'SYSTEM', actorId: null, action: 'PAYMENT_VERIFIED', previousStatus: 'PENDING', newStatus: 'SUCCESS', metadata: null, createdAt: '2026-11-20T10:00:05Z' }]),
      ),
    );
    renderRoute(<TransactionsPage />, { path: '/transactions', route: '/transactions?method=ONLINE' });
    const user = userEvent.setup();
    expect(await screen.findByText('₹3,000.00')).toBeInTheDocument(); // collected
    expect(screen.getByText('₹2,500.00')).toBeInTheDocument(); // net
    expect(queries.at(-1)?.get('paymentMethod')).toBe('ONLINE');

    await user.click(screen.getByRole('radio', { name: /^refunds$/i }));
    await waitFor(() => expect(queries.at(-1)?.get('type')).toBe('REFUND'));

    await user.click((await screen.findAllByText('TXN-1'))[0]);
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Payment verified')).toBeInTheDocument();
  });

  it('builds the report from every page', async () => {
    signInAsAdmin();
    server.use(
      http.get(`${API}/api/admin/transactions`, ({ request }) => {
        const p = Number(new URL(request.url).searchParams.get('page'));
        return HttpResponse.json(page([tx(p * 2 + 1), tx(p * 2 + 2)], { page: p, totalElements: 6, totalPages: 3, last: p === 2 }));
      }),
    );
    const all = await fetchAllTransactions({ from: '2026-11-01', to: '2026-11-30' });
    expect(all.rows.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(all.truncated).toBe(false);
  });
});

describe('Withdrawals', () => {
  it('shows full payout details and requires the UTR to mark paid', async () => {
    signInAsAdmin();
    let paidBody: unknown = null;
    server.use(
      http.get(`${API}/api/admin/withdrawals`, () => HttpResponse.json(page([withdrawal]))),
      http.get(`${API}/api/admin/withdrawals/3`, () => HttpResponse.json(withdrawal)),
      http.post(`${API}/api/admin/withdrawals/3/paid`, async ({ request }) => {
        paidBody = await request.json();
        return HttpResponse.json({ ...withdrawal, status: 'PAID', payoutReference: 'UTR998877', paidAt: '2026-11-24T10:00:00Z' });
      }),
    );
    renderRoute(<WithdrawalsPage />, { path: '/withdrawals', route: '/withdrawals?open=3' });
    const user = userEvent.setup();
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('123456789012')).toBeInTheDocument();
    expect(within(drawer).getByText('HDFC0001234')).toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: /mark paid/i }));
    const dialog = await screen.findByRole('dialog', { name: /mark as paid/i });
    await user.click(within(dialog).getByRole('button', { name: /mark as paid/i }));
    expect(await within(dialog).findByText(/is required/i)).toBeInTheDocument();
    expect(paidBody).toBeNull();

    await user.type(within(dialog).getByLabelText(/utr/i), 'UTR998877');
    await user.click(within(dialog).getByRole('button', { name: /mark as paid/i }));
    await waitFor(() => expect(paidBody).toEqual({ payoutReference: 'UTR998877', note: null }));
  });
});

describe('Payment settings', () => {
  it('changes the payment mode after confirmation and requires a key secret the first time', async () => {
    signInAsAdmin();
    let modeBody: unknown = null;
    let gatewayCalled = false;
    server.use(
      http.get(`${API}/api/admin/settings/payment-mode`, () => HttpResponse.json({ paymentMode: 'BOTH' })),
      http.patch(`${API}/api/admin/settings/payment-mode`, async ({ request }) => {
        modeBody = await request.json();
        return HttpResponse.json({ paymentMode: 'PAY_AT_HALL_ONLY' });
      }),
      http.get(`${API}/api/admin/payment-gateway/razorpay`, () => new HttpResponse(null, { status: 404 })),
      http.put(`${API}/api/admin/payment-gateway/razorpay`, () => {
        gatewayCalled = true;
        return HttpResponse.json({});
      }),
    );
    renderRoute(<PaymentSettingsPage />, { path: '/settings/payments' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: /pay at hall only/i }));
    await user.click(await screen.findByRole('button', { name: /^switch$/i }));
    await waitFor(() => expect(modeBody).toEqual({ paymentMode: 'PAY_AT_HALL_ONLY' }));

    expect(await screen.findByText('Not configured')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/key id/i), 'rzp_test_ABC123');
    await user.click(screen.getByRole('button', { name: /save razorpay settings/i }));
    expect(await screen.findByText(/required the first time/i)).toBeInTheDocument();
    expect(gatewayCalled).toBe(false);
  });
});

describe('Offers', () => {
  it('rejects a percentage over 100 before calling the API', async () => {
    signInAsAdmin();
    let created = false;
    server.use(
      http.get(`${API}/api/admin/offers`, () => HttpResponse.json(page([]))),
      http.post(`${API}/api/admin/offers`, () => {
        created = true;
        return HttpResponse.json({});
      }),
    );
    renderRoute(<OffersPage />, { path: '/offers' });
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: /new offer/i }))[0]);
    const sheet = await screen.findByRole('dialog');
    await user.type(within(sheet).getByLabelText(/^title/i), 'Mega sale');
    const value = within(sheet).getByLabelText(/percent off/i);
    await user.clear(value);
    await user.type(value, '150');
    await user.click(within(sheet).getByRole('button', { name: /create offer/i }));
    expect(await within(sheet).findByText(/at most 100/i)).toBeInTheDocument();
    expect(created).toBe(false);
  });
});

describe('mediaUrl', () => {
  it('re-roots internal media URLs on the gateway and leaves external ones alone', () => {
    expect(mediaUrl('http://studyhall-service:8083/api/studyhalls/media/5/a.jpg')).toBe(`${API_BASE_URL}/api/studyhalls/media/5/a.jpg`);
    expect(mediaUrl('/api/studyhalls/media/5/a.jpg')).toBe(`${API_BASE_URL}/api/studyhalls/media/5/a.jpg`);
    expect(mediaUrl('https://cdn.example.com/x.png')).toBe('https://cdn.example.com/x.png');
    expect(mediaUrl(null)).toBeUndefined();
  });
});
