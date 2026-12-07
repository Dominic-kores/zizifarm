import test from "node:test";

import assert from "node:assert/strict";

import {
  toMinor,
} from "../src/utils/money.js";

import {
  normalizePhone,
} from "../src/utils/phone.js";

import {
  productionError,
  validPurpose,
} from "../src/config/livestock.js";

import {
  samePayment,
  stripeMatches,
  mpesaMatches,
  creditPayment,
} from "../src/services/paymentRules.js";

// ==========================================
// CURRENCY TESTS
// ==========================================

test("Convert KES into integer minor units", () => {
  assert.equal(
    toMinor("1500.25"),

    150025
  );
});

test("Convert whole shillings correctly", () => {
  assert.equal(
    toMinor("500"),

    50000
  );
});

test("Reject negative financial amounts", () => {
  assert.throws(() => {
    toMinor("-50");
  });
});

test("Reject zero financial amounts", () => {
  assert.throws(() => {
    toMinor("0");
  });
});

test("Reject excessive decimal precision", () => {
  assert.throws(() => {
    toMinor("100.123");
  });
});

// ==========================================
// PHONE NORMALIZATION
// ==========================================

test("Normalize local Kenyan phone number", () => {
  assert.equal(
    normalizePhone("0712 345 678"),

    "+254712345678"
  );
});

test("Normalize international phone number", () => {
  assert.equal(
    normalizePhone("254712345678"),

    "+254712345678"
  );
});

// ==========================================
// LIVESTOCK BUSINESS RULES
// ==========================================

test("Allow dairy cattle production", () => {
  assert.equal(
    productionError(
      {
        species: "CATTLE",

        sex: "FEMALE",
      },

      "MILK",

      12.5
    ),

    null
  );
});

test("Reject milk production for pigs", () => {
  assert.ok(
    productionError(
      {
        species: "PIG",

        currentCount: 30,
      },

      "MILK",

      20
    )
  );
});

test("Reject fractional egg quantities", () => {
  assert.ok(
    productionError(
      {
        species: "POULTRY",

        currentCount: 500,
      },

      "EGGS",

      10.5
    )
  );
});

test("Reject production for empty groups", () => {
  assert.ok(
    productionError(
      {
        species: "POULTRY",

        currentCount: 0,
      },

      "EGGS",

      10
    )
  );
});

test("Reject milk records for male animals", () => {
  assert.ok(
    productionError(
      {
        species: "GOAT",

        sex: "MALE",
      },

      "MILK",

      10
    )
  );
});

test("Validate species-specific farming purposes", () => {
  assert.equal(
    validPurpose("POULTRY", "LAYERS"),

    true
  );

  assert.equal(
    validPurpose("PIG", "DAIRY"),

    false
  );
});

// ==========================================
// PAYMENT TEST DATA
// ==========================================

const payment = {
  id: "payment-1",

  farmId: "farm-1",

  provider: "STRIPE",

  providerId: "cs_test_demo",

  amountMinor: 150000,

  currency: "KES",

  description: "Egg sale",

  phone: null,

  requestedBy: "user-1",
};

const stripeSession = {
  id: "cs_test_demo",

  mode: "payment",

  livemode: false,

  payment_status: "paid",

  currency: "kes",

  amount_total: 150000,

  metadata: {
    paymentId: "payment-1",

    farmId: "farm-1",
  },

  client_reference_id: "payment-1",
};

// ==========================================
// PAYMENT VERIFICATION TESTS
// ==========================================

test("Accept matching verified Stripe payment", () => {
  assert.equal(
    stripeMatches(payment, stripeSession),

    true
  );
});

test("Reject mismatched Stripe amount", () => {
  assert.equal(
    stripeMatches(payment, {
      ...stripeSession,

      amount_total: 100,
    }),

    false
  );
});

test("Reject unpaid Stripe Checkout session", () => {
  assert.equal(
    stripeMatches(payment, {
      ...stripeSession,

      payment_status: "unpaid",
    }),

    false
  );
});

test("Reject live Stripe payment", () => {
  assert.equal(
    stripeMatches(payment, {
      ...stripeSession,

      livemode: true,
    }),

    false
  );
});

test("Reject mismatched Stripe farm metadata", () => {
  assert.equal(
    stripeMatches(payment, {
      ...stripeSession,

      metadata: {
        ...stripeSession.metadata,

        farmId: "different-farm",
      },
    }),

    false
  );
});

test("Accept identical payment retry", () => {
  assert.equal(
    samePayment(payment, payment),

    true
  );
});

test("Reject changed amount on payment retry", () => {
  assert.equal(
    samePayment(payment, {
      ...payment,

      amountMinor: 200000,
    }),

    false
  );
});

test("Accept correlated successful M-Pesa query", () => {
  assert.equal(
    mpesaMatches(
      {
        provider: "MPESA",

        providerId: "checkout-123",

        merchantRequestId: "merchant-123",
      },

      {
        CheckoutRequestID: "checkout-123",

        MerchantRequestID: "merchant-123",

        ResponseCode: "0",

        ResultCode: "0",
      }
    ),

    true
  );
});

test("Reject mismatched M-Pesa checkout reference", () => {
  assert.equal(
    mpesaMatches(
      {
        provider: "MPESA",

        providerId: "checkout-123",
      },

      {
        CheckoutRequestID: "different-checkout",

        ResponseCode: "0",

        ResultCode: "0",
      }
    ),

    false
  );
});

// ==========================================
// DUPLICATE FINANCIAL CREDIT TEST
// ==========================================

test("Already verified payment creates no duplicate income", async () => {
  let transactionsCreated = 0;

  // Simulate an already-processed database payment.
  const mockTransaction = {
    payment: {
      updateMany: async () => ({
        count: 0,
      }),
    },

    transaction: {
      create: async () => {
        transactionsCreated++;
      },
    },
  };

  const result = await creditPayment(
    mockTransaction,

    payment,

    payment.providerId
  );

  assert.equal(result, false);

  assert.equal(transactionsCreated, 0);
});