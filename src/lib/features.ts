/**
 * Refunds are TEMPORARILY DISABLED until the refund backend integration is ready (studyhall-service
 * spacz.payment.refund.enabled is off too). Refund options show this notice; refund history stays visible.
 * Set to true together with the backend flag to bring refunds back.
 */
export const REFUNDS_ENABLED = false;

export const REFUNDS_UNAVAILABLE_TITLE = 'Refunds are temporarily unavailable';
export const REFUNDS_UNAVAILABLE_MESSAGE =
  'Refund processing is coming soon. No refund is sent to students right now; payments that need a refund wait as Refund pending and are processed once refunds are switched on.';
