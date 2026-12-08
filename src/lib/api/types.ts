/**
 * Domain types mirroring the Java DTOs exposed through the SPACZ gateway.
 * Field names and nullability follow the records in spacz-platform (admin-service client DTOs,
 * studyhall-service DTOs, auth-service AccountDto). Timestamps are ISO-8601 UTC strings,
 * dates are YYYY-MM-DD, money is a JSON number (INR).
 */

// ---------- common ----------
export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export type Role = 'ADMIN' | 'USER' | 'VENDOR';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
export type VendorStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'ACTIVE' | 'INACTIVE';
export type StudyHallStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'ACTIVE'
  | 'INACTIVE';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'EXPIRED';
export type BookingPlan = 'DAILY' | 'MONTHLY';
export type EnrollmentStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type EnrollmentSource = 'BOOKING' | 'WALK_IN';
export type SeatStatus = 'AVAILABLE' | 'RESERVED' | 'MAINTENANCE' | 'INACTIVE';
export type SeatType = 'STANDARD' | 'PREMIUM' | 'CABIN' | 'WINDOW' | 'ACCESSIBLE';
export type PreparationStatus = 'PLANNED' | 'IN_PROGRESS' | 'PAUSED' | 'COMPLETED' | 'DROPPED';
export type ActivityType =
  | 'PROFILE_CREATED'
  | 'PROFILE_UPDATED'
  | 'PROGRAM_ADDED'
  | 'PROGRAM_UPDATED'
  | 'PROGRAM_REMOVED'
  | 'BOOKING_CREATED'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_COMPLETED'
  | 'BOOKING_EXPIRED';

export const AUDIT_ACTIONS = [
  'USER_SUSPENDED',
  'USER_ACTIVATED',
  'VENDOR_APPROVED',
  'VENDOR_REJECTED',
  'VENDOR_SUSPENDED',
  'VENDOR_ACTIVATED',
  'STUDY_HALL_APPROVED',
  'STUDY_HALL_REJECTED',
  'STUDY_HALL_SUSPENDED',
  'STUDY_HALL_ACTIVATED',
  'PROGRAM_CREATED',
  'PROGRAM_UPDATED',
  'PROGRAM_DEACTIVATED',
  'CATEGORY_CREATED',
  'CATEGORY_UPDATED',
  'CATEGORY_DELETED',
  'CATEGORY_HALLS_UPDATED',
  'AMENITY_CREATED',
  'AMENITY_UPDATED',
  'USER_REGISTERED',
  'VENDOR_REGISTERED',
  'VENDOR_SUBMITTED',
  'STUDY_HALL_CREATED',
  'STUDY_HALL_UPDATED',
  'STUDY_HALL_SUBMITTED',
  'STUDY_HALL_DELETED',
  'OFFER_CREATED',
  'OFFER_UPDATED',
  'OFFER_ACTIVATED',
  'OFFER_DEACTIVATED',
  'OFFER_ARCHIVED',
  'PLATFORM_UPDATE_CREATED',
  'PLATFORM_UPDATE_UPDATED',
  'PLATFORM_UPDATE_PUBLISHED',
  'PLATFORM_UPDATE_UNPUBLISHED',
  'PLATFORM_UPDATE_ARCHIVED',
  'PAYMENT_GATEWAY_CONFIG_UPDATED',
  'PAYMENT_MODE_CHANGED',
  'VENDOR_PAY_AT_HALL_UPDATED',
  'WITHDRAWAL_PROCESSING',
  'WITHDRAWAL_PAID',
  'WITHDRAWAL_REJECTED',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const AUDIT_ENTITY_TYPES = [
  'VENDOR',
  'STUDY_HALL',
  'USER_ACCOUNT',
  'PROGRAM',
  'CATEGORY',
  'AMENITY',
  'OFFER',
  'PLATFORM_UPDATE',
  'PAYMENT_GATEWAY_CONFIG',
  'PLATFORM_SETTING',
  'WITHDRAWAL',
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];
export const ACTOR_ROLES = ['ADMIN', 'VENDOR', 'USER', 'SYSTEM'] as const;
export type ActorRole = (typeof ACTOR_ROLES)[number];

// ---------- auth ----------
export interface Account {
  id: number;
  email: string | null;
  phone: string | null;
  role: Role;
  status: AccountStatus;
  passwordSet: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: Account;
}

export interface OtpRequestResponse {
  phone: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
  /** Development only (OTP_EXPOSE_CODE=true). */
  devCode?: string;
}

// ---------- admin ----------
export interface AdminProfile {
  id: number;
  adminUserId: number;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  title: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  totalVendorAccounts: number;
  totalAdmins: number;
}
export interface VendorStats {
  totalVendors: number;
  draftVendors: number;
  pendingVendors: number;
  approvedVendors: number;
  suspendedVendors: number;
  rejectedVendors: number;
}
export interface StudyHallStats {
  totalStudyHalls: number;
  activeStudyHalls: number;
  pendingApproval: number;
  suspendedStudyHalls: number;
  totalSeats: number;
  activePrograms: number;
}
export interface BookingStats {
  totalBookings: number;
  todaysBookings: number;
  occupiedSeatsToday: number;
  pendingBookings: number;
  confirmedBookings: number;
  activeEnrollments: number;
}
/** Each group is null when the service that owns it did not respond. */
export interface DashboardResponse {
  users: UserStats | null;
  vendors: VendorStats | null;
  studyHalls: StudyHallStats | null;
  bookings: BookingStats | null;
  unavailableServices: string[] | null;
  generatedAt: string;
}

// ---------- user-service ----------
export interface UserProfile {
  id: number;
  userId: number;
  email: string | null;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  profileImageUrl: string | null;
  dateOfBirth: string | null;
  city: string | null;
  state: string | null;
  educationLevel: string | null;
  preferredCity: string | null;
  /** Permanent public SPACZ ID (e.g. SPZ4K7Q2M9); a study hall adds the student as a tenant with it. */
  spaczId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserProgram {
  id: number;
  userId: number;
  programId: number;
  programCode: string;
  programName: string;
  startDate: string | null;
  targetDate: string | null;
  status: PreparationStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: number;
  type: ActivityType;
  description: string;
  referenceType: string | null;
  referenceId: number | null;
  createdAt: string;
}

// ---------- studyhall-service ----------
export interface VendorProfile {
  id: number;
  vendorId: number;
  businessName: string | null;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  gstNumber: string | null;
  description: string | null;
  logoUrl: string | null;
  status: VendorStatus;
  statusReason: string | null;
  missingForSubmission: string[] | null;
  submittedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Admin switch for Pay at Hall at this vendor's halls; absent on backends before 2026-11-24. */
  payAtHallEnabled?: boolean | null;
  /** Public profile links shown on the vendor's halls in the student app (validated server-side). */
  instagramUrl?: string | null;
  linkedinUrl?: string | null;
  websiteUrl?: string | null;
}

export interface AdminVendor {
  profile: VendorProfile;
  studyHallCount: number;
  activeStudyHallCount: number;
}

/** `account` is omitted (NON_NULL) when auth-service could not be reached. */
export interface AdminVendorDetail {
  vendor: AdminVendor;
  account?: Account;
}

export interface Enrollment {
  id: number;
  studyHallId: number;
  studyHallName: string;
  student: { userId: number | null; name: string; phone: string | null; email: string | null; account: boolean };
  program: ProgramRef | null;
  seatId: number | null;
  seatNumber: string | null;
  plan: BookingPlan | null;
  startDate: string;
  endDate: string | null;
  status: EnrollmentStatus;
  source: EnrollmentSource;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Fields are omitted (NON_NULL) when they do not apply or failed to load (see `warnings`). */
export interface AdminUserDetail {
  account: Account;
  profile?: UserProfile;
  programs?: UserProgram[];
  enrollments?: Enrollment[];
  vendor?: AdminVendor;
  warnings?: string[];
}

export interface StudyHallSummary {
  id: number;
  vendorId: number;
  vendorBusinessName: string | null;
  name: string;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pricePerDay: number;
  pricePerMonth: number | null;
  status: StudyHallStatus;
  coverImageUrl: string | null;
  seatCount: number;
}

export interface HallImage {
  id: number;
  url: string;
  caption: string | null;
  displayOrder: number;
  cover: boolean;
}

export interface Amenity {
  id: number;
  code: string;
  name: string;
  icon: string | null;
  description: string | null;
  active: boolean;
}

export interface ProgramRef {
  programId: number;
  code: string;
  name: string;
}

export type DayOfWeek = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

export interface OperatingHours {
  dayOfWeek: DayOfWeek;
  openTime: string | null;
  closeTime: string | null;
  closed: boolean;
}

export interface BlockSummary {
  id: number;
  name: string;
  totalRows: number;
  totalColumns: number;
  seatCount: number;
  dailyPrice: number | null;
  monthlyPrice: number | null;
  amenities: string[] | null;
}

export interface StudyHallDetail {
  id: number;
  vendorId: number;
  vendorBusinessName: string | null;
  name: string;
  description: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  contactPhone: string | null;
  contactEmail: string | null;
  pricePerDay: number;
  pricePerMonth: number | null;
  rules: string | null;
  status: StudyHallStatus;
  statusReason: string | null;
  images: HallImage[] | null;
  amenities: Amenity[] | null;
  programs: ProgramRef[] | null;
  operatingHours: OperatingHours[] | null;
  blocks: BlockSummary[] | null;
  totalSeats: number;
  submittedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Seat {
  id: number;
  blockId: number;
  seatNumber: string;
  row: number;
  column: number;
  seatType: SeatType;
  status: SeatStatus;
  pricePerDay: number | null;
  pricePerMonth: number | null;
  /** Present when the seat map is requested for a date range. */
  available?: boolean;
}

export interface Block {
  id: number;
  name: string;
  totalRows: number;
  totalColumns: number;
  displayOrder: number;
  dailyPrice: number | null;
  monthlyPrice: number | null;
  amenities: Amenity[] | null;
  seats: Seat[];
}

export interface SeatMap {
  studyHallId: number;
  startDate: string;
  endDate: string;
  blocks: Block[];
}

export interface Booking {
  id: number;
  bookingReference: string;
  userId: number;
  studyHallId: number;
  studyHallName: string | null;
  studyHallCity: string | null;
  seatId: number;
  seatNumber: string | null;
  programId: number | null;
  programName: string | null;
  plan: BookingPlan;
  startDate: string;
  endDate: string;
  units: number;
  unitPrice: number;
  totalPrice: number;
  status: BookingStatus;
  holdExpiresAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  /** Fields added with the payments module; absent on older backends. */
  updatedAt?: string | null;
  baseAmount?: number | null;
  discountAmount?: number | null;
  offerId?: number | null;
  offerTitle?: string | null;
  platformCharges?: number | null;
  taxes?: number | null;
}

export interface Program {
  id: number;
  code: string;
  name: string;
  description: string | null;
  category: string;
  active: boolean;
}

export interface ProgramInput {
  code: string;
  name: string;
  description?: string | null;
  category: string;
  active?: boolean;
}

export interface AmenityInput {
  code: string;
  name: string;
  icon?: string | null;
  description?: string | null;
  active?: boolean;
}

// ---------- audit ----------
export interface AuditLog {
  id: number;
  actorUserId: number | null;
  actorEmail: string | null;
  actorRole: ActorRole | null;
  action: AuditAction;
  entityType: AuditEntityType | null;
  entityId: number | null;
  description: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  correlationId: string | null;
  sourceService: string | null;
  timestamp: string;
}

// ---------- student names (admin-service GET /api/admin/users/summaries) ----------
export interface UserSummary {
  userId: number;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
}

// ---------- payments & ledger (studyhall-service via admin-service) ----------
export type PaymentMethod = 'ONLINE' | 'PAY_AT_HALL';
export const PAYMENT_METHODS: PaymentMethod[] = ['ONLINE', 'PAY_AT_HALL'];
export type PaymentStatus =
  | 'CREATED'
  | 'PENDING'
  | 'PROCESSING'
  | 'AWAITING_VENDOR_CONFIRMATION'
  | 'SUCCESS'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUND_PENDING'
  | 'REFUNDED';
export type TransactionType = 'PAYMENT' | 'REFUND';
export type TransactionStatus = 'PENDING' | 'SUCCESS';
export type PaymentMode = 'ONLINE_ONLY' | 'PAY_AT_HALL_ONLY' | 'BOTH';

/** HistoryViews.TransactionView: one ledger row (money received or refunded). */
export interface Transaction {
  id: number;
  transactionReference: string;
  type: TransactionType;
  status: TransactionStatus;
  paymentId: number | null;
  bookingId: number | null;
  bookingReference: string | null;
  userId: number | null;
  vendorId: number | null;
  studyHallId: number | null;
  paymentMethod: PaymentMethod | null;
  amount: number;
  currency: string;
  gatewayProvider: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  gatewayRefundId: string | null;
  collectedByVendorId: number | null;
  description: string | null;
  occurredAt: string;
  completedAt: string | null;
}

/** HistoryViews.TransactionSummary: net = collected - refunded - refundPending. */
export interface TransactionSummary {
  from: string | null;
  to: string | null;
  currency: string;
  paymentCount: number;
  collected: number;
  refundCount: number;
  refunded: number;
  refundPending: number;
  net: number;
  collectedByMethod: Partial<Record<PaymentMethod, number>>;
}

export interface PaymentAttempt {
  attemptNumber: number;
  gatewayProvider: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  status: PaymentStatus;
  failureCode: string | null;
  failureReason: string | null;
  signatureVerified: boolean | null;
  createdAt: string;
}

/** PaymentAdminViews.PaymentView */
export interface AdminPayment {
  paymentId: number;
  bookingId: number;
  bookingReference: string | null;
  userId: number;
  vendorId: number | null;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  currency: string;
  failureReason: string | null;
  expiresAt: string | null;
  gatewayRefundId: string | null;
  refundedAt: string | null;
  createdAt: string;
  updatedAt: string;
  attempts: PaymentAttempt[] | null;
}

/** PaymentAdminViews.AuditEventView: never contains Pay-at-Hall tokens or codes. */
export interface PaymentAuditEvent {
  id: number;
  paymentId: number;
  actorType: string | null;
  actorId: number | null;
  action: string;
  previousStatus: string | null;
  newStatus: string | null;
  metadata: string | null;
  createdAt: string;
}

export interface BookingStatusChange {
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  actorType: 'USER' | 'VENDOR' | 'ADMIN' | 'SYSTEM' | null;
  actorId: number | null;
  paymentId: number | null;
  reason: string | null;
  at: string;
}

export interface BookingPaymentSummary {
  paymentId: number;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  currency: string;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

/** HistoryViews.BookingHistory: oldest first. */
export interface BookingHistory {
  bookingId: number;
  bookingReference: string;
  currentStatus: BookingStatus;
  totalPrice: number;
  statusHistory: BookingStatusChange[];
  payments: BookingPaymentSummary[];
  transactions: Transaction[];
}

/** PaymentGatewayDtos.ConfigResponse: secrets always masked. */
export interface GatewayConfig {
  id: number;
  provider: string;
  mode: string | null;
  keyId: string | null;
  keySecretMasked: string | null;
  webhookSecretMasked: string | null;
  webhookSecretConfigured: boolean;
  active: boolean;
  updatedBy: number | null;
  updatedAt: string | null;
}

export interface GatewayConfigInput {
  keyId: string;
  /** Blank keeps the stored secret (required the first time). */
  keySecret?: string;
  webhookSecret?: string;
  mode: 'TEST' | 'LIVE';
  isActive: boolean;
}

// ---------- partner wallet & withdrawals ----------
export type WithdrawalStatus = 'PENDING' | 'PROCESSING' | 'PAID' | 'REJECTED' | 'CANCELLED';
export const WITHDRAWAL_STATUSES: WithdrawalStatus[] = ['PENDING', 'PROCESSING', 'PAID', 'REJECTED', 'CANCELLED'];
export type PayoutMethod = 'UPI' | 'BANK_ACCOUNT';
export type WalletEntryType = 'BOOKING_EARNING' | 'BOOKING_REFUND' | 'PAY_AT_HALL_FEE' | 'WITHDRAWAL' | 'WITHDRAWAL_REVERSAL';

/** WalletResponses.AdminWithdrawalView: full payout details (unmasked account number). */
export interface AdminWithdrawal {
  id: number;
  reference: string;
  vendorId: number;
  vendorBusinessName: string | null;
  vendorPhone: string | null;
  amount: number;
  currency: string;
  status: WithdrawalStatus;
  payoutMethod: PayoutMethod;
  upiId: string | null;
  accountHolderName: string | null;
  accountNumber: string | null;
  ifscCode: string | null;
  bankName: string | null;
  vendorNote: string | null;
  adminNote: string | null;
  rejectionReason: string | null;
  payoutReference: string | null;
  processedByAdminId: number | null;
  requestedAt: string;
  processingAt: string | null;
  paidAt: string | null;
  rejectedAt: string | null;
  cancelledAt: string | null;
}

/** WalletResponses.WithdrawalResponse (vendor view, masked), used inside the wallet summary. */
export interface VendorWithdrawal {
  id: number;
  reference: string;
  amount: number;
  currency: string;
  status: WithdrawalStatus;
  payoutDisplayName: string | null;
  requestedAt: string;
}

export interface WalletSummary {
  currency: string;
  availableBalance: number;
  pendingBalance: number;
  inWithdrawal: number;
  totalEarned: number;
  totalWithdrawn: number;
  minWithdrawalAmount: number;
  maxWithdrawalAmount: number;
  settlementHoldHours: number;
  canWithdraw: boolean;
  withdrawBlockedReason: string | null;
  openWithdrawal: VendorWithdrawal | null;
}

export interface WalletEntry {
  id: number;
  type: WalletEntryType;
  /** Credit > 0, debit < 0. */
  amount: number;
  currency: string;
  description: string | null;
  bookingId: number | null;
  bookingReference: string | null;
  withdrawalId: number | null;
  availableAt: string | null;
  pending: boolean;
  createdAt: string;
}

// ---------- offers & platform updates (admin-service) ----------
export type DiscountType = 'PERCENTAGE' | 'FLAT';
export type ApplicablePlan = 'ANY' | 'DAILY' | 'MONTHLY';

export interface Offer {
  id: number;
  title: string;
  description: string | null;
  imageUrl: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minBookingAmount: number | null;
  applicablePlan: ApplicablePlan | null;
  firstBookingOnly: boolean;
  terms: string | null;
  startAt: string;
  endAt: string;
  active: boolean;
  /** Active and within startAt..endAt right now. */
  live: boolean;
  priority: number;
  createdAt: string;
  updatedAt: string;
  /** Who the offer applies to; absent on older backends (= everyone). */
  targetType?: OfferTargetType;
  targetIds?: number[];
}

export type OfferTargetType = 'ALL_USERS' | 'STUDY_HALLS' | 'USERS' | 'VENDORS';

export interface OfferInput {
  title: string;
  description?: string | null;
  imageUrl?: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscount?: number | null;
  minBookingAmount?: number | null;
  applicablePlan?: ApplicablePlan;
  firstBookingOnly?: boolean;
  terms?: string | null;
  startAt: string;
  endAt: string;
  active?: boolean;
  priority?: number;
  targetType?: OfferTargetType;
  targetIds?: number[];
}

export interface PlatformUpdate {
  id: number;
  title: string;
  description: string;
  published: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformUpdateInput {
  title: string;
  description: string;
  /** null keeps the current publish state on update. */
  published?: boolean | null;
}

// ---------- notifications (notification-service) ----------
export type NotificationAudience = 'USER' | 'VENDOR' | 'ADMIN' | 'ALL';
export const NOTIFICATION_CATEGORIES = [
  'ANNOUNCEMENT',
  'OFFER',
  'ACCOUNT',
  'APPROVAL',
  'REQUEST',
  'BOOKING',
  'ENROLLMENT',
  'UPLOAD',
  'PAYOUT',
  'ACTIVITY',
  'REGISTRATION',
  'ADMIN',
  'SYSTEM',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export type PushStatus = 'NOT_REQUESTED' | 'PENDING' | 'SENT' | 'FAILED' | 'NO_DEVICES' | 'MUTED';

export interface AdminNotification {
  id: number;
  recipientUserId: number | null;
  audience: NotificationAudience | null;
  category: NotificationCategory;
  type: string | null;
  title: string;
  body: string;
  imageUrl: string | null;
  data: Record<string, string> | null;
  sourceService: string | null;
  createdBy: number | null;
  pushStatus: PushStatus | null;
  pushSuccess: number;
  pushFailure: number;
  pushedAt: string | null;
  createdAt: string;
}

export interface SendNotificationInput {
  audience?: NotificationAudience;
  userIds?: number[];
  category?: NotificationCategory;
  title: string;
  body: string;
  imageUrl?: string | null;
  push?: boolean;
  highPriority?: boolean;
}

export interface PushStatusInfo {
  provider: string;
  devices: Record<string, number>;
}

/** The signed-in admin's own inbox (GET /api/notifications/inbox). */
export interface InboxNotification {
  id: number;
  category: string;
  type: string | null;
  title: string;
  body: string;
  imageUrl: string | null;
  entityType: string | null;
  entityId: number | null;
  data: Record<string, string> | null;
  broadcast: boolean;
  read: boolean;
  createdAt: string;
}

// ---------- hall layout (studyhall-service GET /api/studyhalls/{id}/layout) ----------
export type LayoutCellType =
  | 'EMPTY'
  | 'SEAT'
  | 'WALKWAY'
  | 'ENTRANCE'
  | 'EXIT'
  | 'TABLE'
  | 'WALL'
  | 'PILLAR'
  | 'RECEPTION'
  | 'STAIRS'
  | 'LIFT'
  | 'RESTROOM'
  | 'AC'
  | 'OTHER';

/** Fields are omitted (NON_NULL) when they do not apply to the cell type. */
export interface LayoutCell {
  row: number;
  column: number;
  type: LayoutCellType;
  label?: string;
  seatId?: number;
  seatNumber?: string;
  seatType?: SeatType;
  status?: SeatStatus;
  available?: boolean;
  pricePerDay?: number;
  pricePerMonth?: number;
  direction?: string;
  position?: string;
}

export interface BlockLayout {
  id: number;
  name: string;
  displayOrder: number;
  dailyPrice: number | null;
  monthlyPrice: number | null;
  layout: { layoutType: string; rows: number; columns: number; version: number; cells: LayoutCell[] } | null;
}

export interface FloorLayout {
  id: number;
  floorNumber: number;
  name: string | null;
  description: string | null;
  displayOrder: number;
  blocks: BlockLayout[];
}

export interface HallLayout {
  studyHallId: number;
  startDate: string;
  endDate: string;
  floors: FloorLayout[];
}
