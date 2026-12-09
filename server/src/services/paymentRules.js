// ==========================================
// STRIPE PAYMENT VALIDATION
// ==========================================

// Read directly so these rules stay usable without the
// full application configuration (for example in unit tests).
function stripeLive() {
  return process.env.STRIPE_MODE === "live";
}

// Confirm that an authenticated Stripe session matches
// the exact payment stored in Zizifarm.
export function stripeMatches(payment, session) {
  return (
    payment.provider === "STRIPE" &&

    // Accept an unbound session only when all other
    // metadata and reference checks also match.
    (!payment.providerId ||
      session.id === payment.providerId) &&

    typeof session.id === "string" &&

    session.id.startsWith(
      stripeLive() ? "cs_live_" : "cs_test_"
    ) &&

    session.mode === "payment" &&

    session.livemode === stripeLive() &&

    session.payment_status === "paid" &&

    session.currency === payment.currency.toLowerCase() &&

    session.amount_total === payment.amountMinor &&

    session.metadata?.paymentId === payment.id &&

    session.metadata?.farmId === payment.farmId &&

    session.client_reference_id === payment.id
  );
}

// ==========================================
// M-PESA PAYMENT VALIDATION
// ==========================================

// Daraja's authenticated STK status query is correlated
// using the stored checkout and merchant request IDs.
//
// Unlike Stripe, a standard STK query may not provide
// the payment amount in its response.
export function mpesaMatches(payment, result) {
  return (
    payment.provider === "MPESA" &&

    !!payment.providerId &&

    result.CheckoutRequestID === payment.providerId &&

    String(result.ResponseCode) === "0" &&

    String(result.ResultCode) === "0" &&

    (
      !payment.merchantRequestId ||
      result.MerchantRequestID === payment.merchantRequestId
    )
  );
}

// ==========================================
// IDEMPOTENT REQUEST COMPARISON
// ==========================================

// A reused idempotency key must refer to the same sale.
export function samePayment(existing, input) {
  return (
    existing.provider === input.provider &&

    existing.amountMinor === input.amountMinor &&

    existing.description === input.description &&

    (existing.phone || null) === (input.phone || null)
  );
}

// ==========================================
// ATOMIC PAYMENT RECONCILIATION
// ==========================================

// Always execute this function inside a database transaction.
//
// If financial recording fails, marking the payment
// as successful must also be rolled back.
export async function creditPayment(
  tx,
  payment,
  providerId
) {
  // Update only payments that have not already succeeded.
  const changed = await tx.payment.updateMany({
    where: {
      id: payment.id,

      provider: payment.provider,

      status: {
        not: "SUCCEEDED",
      },

      OR: [
        { providerId: null },
        { providerId },
      ],
    },

    data: {
      status: "SUCCEEDED",

      providerId,

      verifiedAt: new Date(),
    },
  });

  // Another verification request may already have succeeded.
  if (!changed.count) {
    return false;
  }

  // Create exactly one verified income transaction.
  await tx.transaction.create({
    data: {
      farmId: payment.farmId,

      paymentId: payment.id,

      type: "INCOME",

      method: payment.provider,

      amountMinor: payment.amountMinor,

      currency: payment.currency,

      category: "Farm sales",

      description: payment.description,

      reference: providerId,

      recordedBy: payment.requestedBy,
    },
  });

  return true;
}