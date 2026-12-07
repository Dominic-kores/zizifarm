-- This is an empty migration.-- A production record must belong to exactly one target.
ALTER TABLE "ProductionLog"
ADD CONSTRAINT "production_single_target"
CHECK (num_nonnulls("animalId", "groupId") = 1);

-- A health record must also have exactly one target.
ALTER TABLE "HealthRecord"
ADD CONSTRAINT "health_single_target"
CHECK (num_nonnulls("animalId", "groupId") = 1);

-- Prevent invalid livestock populations.
ALTER TABLE "AnimalGroup"
ADD CONSTRAINT "valid_group_population"
CHECK (
  "initialCount" > 0
  AND "currentCount" >= 0
  AND "currentCount" <= 1000000
);

-- Population movements must have positive counts.
ALTER TABLE "PopulationMovement"
ADD CONSTRAINT "positive_movement_count"
CHECK ("count" > 0);

-- Production quantity cannot be negative.
ALTER TABLE "ProductionLog"
ADD CONSTRAINT "valid_production_quantity"
CHECK ("quantity" >= 0);

-- Egg production must use whole numbers.
ALTER TABLE "ProductionLog"
ADD CONSTRAINT "whole_egg_count"
CHECK (
  "type" <> 'EGGS'
  OR "quantity" = trunc("quantity")
);

-- Financial amounts must be positive.
ALTER TABLE "Payment"
ADD CONSTRAINT "positive_payment_amount"
CHECK ("amountMinor" > 0);

ALTER TABLE "Transaction"
ADD CONSTRAINT "positive_transaction_amount"
CHECK ("amountMinor" > 0);

ALTER TABLE "ExpenseRequest"
ADD CONSTRAINT "positive_expense_amount"
CHECK ("amountMinor" > 0);

-- Restrict financial transaction types.
ALTER TABLE "Transaction"
ADD CONSTRAINT "valid_transaction_type"
CHECK ("type" IN ('INCOME', 'EXPENSE'));

-- Restrict financial payment methods.
ALTER TABLE "Transaction"
ADD CONSTRAINT "valid_transaction_method"
CHECK (
  "method" IN ('CASH', 'BANK', 'MPESA', 'STRIPE', 'OTHER')
);

-- Current MVP uses Kenyan shillings.
ALTER TABLE "Payment"
ADD CONSTRAINT "payment_currency_kes"
CHECK ("currency" = 'KES');

-- M-Pesa payments require whole shillings and a phone.
ALTER TABLE "Payment"
ADD CONSTRAINT "mpesa_payment_rules"
CHECK (
  "provider" <> 'MPESA'
  OR (
    "phone" IS NOT NULL
    AND mod("amountMinor", 100) = 0
  )
);