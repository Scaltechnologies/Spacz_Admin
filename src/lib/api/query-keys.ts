/** Central query-key factory. Prefix keys (e.g. ['vendors']) invalidate a whole family. */
export const qk = {
  dashboard: ['dashboard'] as const,
  authMe: ['auth-me'] as const,
  adminMe: ['admin-me'] as const,
  users: {
    all: ['users'] as const,
    list: (p: object) => ['users', 'list', p] as const,
    detail: (id: number) => ['users', 'detail', id] as const,
    activity: (id: number, p: object) => ['users', 'detail', id, 'activity', p] as const,
  },
  vendors: {
    all: ['vendors'] as const,
    list: (p: object) => ['vendors', 'list', p] as const,
    detail: (id: number) => ['vendors', 'detail', id] as const,
  },
  halls: {
    all: ['halls'] as const,
    list: (p: object) => ['halls', 'list', p] as const,
    detail: (id: number) => ['halls', 'detail', id] as const,
    seats: (id: number, start: string, end: string) => ['halls', 'detail', id, 'seats', start, end] as const,
  },
  bookings: {
    all: ['bookings'] as const,
    list: (p: object) => ['bookings', 'list', p] as const,
    detail: (id: number) => ['bookings', 'detail', id] as const,
  },
  programs: {
    all: ['programs'] as const,
    list: (p: object) => ['programs', 'list', p] as const,
  },
  amenities: ['amenities'] as const,
  categories: {
    all: ['categories'] as const,
    halls: (id: number) => ['categories', 'halls', id] as const,
  },
  audit: {
    all: ['audit'] as const,
    list: (p: object) => ['audit', 'list', p] as const,
  },
  /** Student names, one cache entry per user ID (filled by batched lookups). */
  userName: (id: number) => ['user-name', id] as const,
  layout: (hallId: number, start: string, end: string) => ['halls', 'detail', hallId, 'layout', start, end] as const,
  bookingMoney: {
    payments: (bookingId: number) => ['bookings', 'detail', bookingId, 'payments'] as const,
    history: (bookingId: number) => ['bookings', 'detail', bookingId, 'history'] as const,
  },
  transactions: {
    all: ['transactions'] as const,
    list: (p: object) => ['transactions', 'list', p] as const,
    summary: (p: object) => ['transactions', 'summary', p] as const,
    paymentAudit: (paymentId: number) => ['transactions', 'payment-audit', paymentId] as const,
  },
  withdrawals: {
    all: ['withdrawals'] as const,
    list: (p: object) => ['withdrawals', 'list', p] as const,
    detail: (id: number) => ['withdrawals', 'detail', id] as const,
  },
  wallet: {
    summary: (vendorId: number) => ['wallet', vendorId] as const,
    entries: (vendorId: number, p: object) => ['wallet', vendorId, 'entries', p] as const,
  },
  offers: {
    all: ['offers'] as const,
    list: (p: object) => ['offers', 'list', p] as const,
  },
  updates: {
    all: ['updates'] as const,
    list: (p: object) => ['updates', 'list', p] as const,
  },
  notifications: {
    sent: (p: object) => ['notifications', 'sent', p] as const,
    pushStatus: ['notifications', 'push-status'] as const,
    inbox: (p: object) => ['notifications', 'inbox', p] as const,
    unread: ['notifications', 'unread'] as const,
    all: ['notifications'] as const,
  },
  settings: {
    paymentMode: ['settings', 'payment-mode'] as const,
    gateway: (provider: string) => ['settings', 'gateway', provider] as const,
  },
};
