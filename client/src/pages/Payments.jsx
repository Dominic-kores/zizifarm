import { useState, useRef } from "react";

import {
  Smartphone,
  CreditCard,
  RefreshCw,
  FileDown,
} from "lucide-react";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";
import { useAction } from "../hooks/useAction";

import {
  PageHeader,
  Field,
  Feedback,
  Submit,
  QueryView,
  Status,
  Empty,
} from "../components/UI";

import { money, dateTime } from "../utils/format";
import { downloadPdf } from "../utils/download";

// Set VITE_PAYMENTS_MODE=live only when the backend
// uses MPESA_ENV=production and STRIPE_MODE=live.
const LIVE_PAYMENTS = import.meta.env.VITE_PAYMENTS_MODE === "live";

const initial = {
  amount: "",
  description: "",
  phone: "",
};

// Restrict external checkout links to Stripe's hosted domain.
function safeCheckout(url) {
  try {
    const parsed = new URL(url);

    return parsed.protocol === "https:" &&
      parsed.hostname === "checkout.stripe.com";
  } catch {
    return false;
  }
}

export default function Payments() {
  const { request, refresh } = useApp();
  const { farmId } = useFarm();

  const action = useAction();

  const [provider, setProvider] = useState("MPESA");
  const [form, setForm] = useState(initial);
  const [created, setCreated] = useState(null);

  const attempt = useRef(null);

  const base = `/farms/${farmId}/payments`;
  const payments = useQuery(base);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  // Preserve the original payment request and idempotency key.
  async function submit(event) {
    event.preventDefault();

    if (action.busy || created) return;

    if (!attempt.current) {
      attempt.current = {
        provider,
        payload: {
          amount: form.amount,
          description: form.description,
          ...(provider === "MPESA" ? { phone: form.phone } : {}),
          idempotencyKey: crypto.randomUUID(),
        },
      };
    }

    const original = attempt.current;

    const endpoint = original.provider === "MPESA"
      ? `${base}/mpesa`
      : `${base}/stripe`;

    const result = await action.run(
      () => request(endpoint, {
        method: "POST",
        body: original.payload,
      }),
      { success: "Payment request received" }
    );

    if (result.ok) setCreated(result.data);
  }

  // Avoid accidentally charging twice after an uncertain outcome.
  function newPayment() {
    const unresolved = attempt.current && (
      !created ||
      ["INITIATING", "PENDING", "UNKNOWN"].includes(created.status)
    );

    if (unresolved && !window.confirm(
      "The previous payment may still complete. Check payment history. " +
      "Continue only if this is a separate customer sale."
    )) {
      return;
    }

    attempt.current = null;
    setCreated(null);
    setForm(initial);
    action.setError("");
  }

  // Ask the backend to independently verify payment status.
  async function verify(payment) {
    const result = await action.run(
      () => request(`${base}/${payment.id}/verify`, {
        method: "POST",
      }),
      { success: "Payment status refreshed" }
    );

    if (result.ok && created?.id === result.data.id) {
      setCreated(result.data);
    }
  }

  // Download receipts only for verified payments.
  async function receipt(payment) {
    await action.run(
      () => downloadPdf(
        request,
        `/farms/${farmId}/reports/receipts/${payment.id}.pdf`,
        `zizifarm-receipt-${payment.id.slice(0, 8)}.pdf`
      ),
      { reload: false, success: "Receipt download started" }
    );
  }

  // Prefer refreshed provider status over an older creation response.
  const current = (payments.data || []).find(
    (payment) => payment.id === created?.id
  ) || created;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Payments"
        subtitle="Manage M-Pesa and Stripe collections."
      >
        <button
          className="btn-secondary"
          onClick={refresh}
          disabled={payments.loading}
        >
          <RefreshCw
            size={17}
            className={payments.loading ? "animate-spin" : ""}
          />
          {payments.loading ? "Refreshing…" : "Refresh"}
        </button>
      </PageHeader>

      {!LIVE_PAYMENTS && (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          M-Pesa sandbox and Stripe test mode only.
          Do not use real customer funds.
        </p>
      )}

      <Feedback error={action.error} message={action.message} />

      {/* Payment provider selection */}
      <section className="grid gap-4 md:grid-cols-2">
        {[
          ["MPESA", "M-Pesa", Smartphone],
          ["STRIPE", "Stripe", CreditCard],
        ].map(([value, label, Icon]) => (
          <button
            key={value}
            className={`panel text-left
              ${provider === value ? "border-growth ring-2 ring-green-100" : ""}`}
            disabled={action.busy || !!attempt.current}
            aria-pressed={provider === value}
            onClick={() => setProvider(value)}
          >
            <Icon
              size={35}
              className={value === "MPESA" ? "text-growth" : "text-indigo-600"}
            />

            <h2 className="mt-3 text-xl font-bold">{label}</h2>
          </button>
        ))}
      </section>

      {/* Payment creation form */}
      <form className="panel space-y-4" onSubmit={submit}>
        <h2 className="section-title">
          Create {provider === "MPESA" ? "M-Pesa" : "Stripe"} payment
        </h2>

        <fieldset
          disabled={action.busy || !!attempt.current}
          className="grid gap-4 md:grid-cols-2"
        >
          <Field label="Amount (KES)">
            <input
              type="number"
              className="field"
              min={provider === "MPESA" ? "1" : "0.01"}
              max={provider === "MPESA" ? "150000" : "9999999.99"}
              step={provider === "MPESA" ? "1" : "0.01"}
              value={form.amount}
              required
              onChange={(e) => update("amount", e.target.value)}
            />
          </Field>

          <Field label="Description">
            <input
              className="field"
              maxLength={200}
              placeholder="Sale of breeding goat"
              value={form.description}
              required
              onChange={(e) => update("description", e.target.value)}
            />
          </Field>

          {provider === "MPESA" && (
            <Field
              label={LIVE_PAYMENTS
                ? "M-Pesa phone number"
                : "Daraja test phone number"}
            >
              <input
                type="tel"
                className="field"
                value={form.phone}
                required
                onChange={(e) => update("phone", e.target.value)}
              />
            </Field>
          )}
        </fieldset>

        <div className="flex flex-wrap gap-2">
          {!created && (
            <Submit busy={action.busy}>
              {attempt.current
                ? "Retry original request"
                : provider === "MPESA"
                  ? "Send STK Push"
                  : "Create Stripe Checkout"}
            </Submit>
          )}

          <button
            type="button"
            className="btn-secondary"
            disabled={action.busy}
            onClick={newPayment}
          >
            New payment
          </button>
        </div>

        {/* Display the current provider response. */}
        {current && (
          <div className="space-y-3 rounded-xl bg-slate-50 p-4">
            <div className="flex justify-between">
              <strong>{money(current.amountMinor)}</strong>
              <Status value={current.status} />
            </div>

            {current.status === "UNKNOWN" && (
              <p className="text-sm text-amber-800">
                Payment outcome uncertain. Do not create another charge
                for this sale.
              </p>
            )}

            {current.provider === "STRIPE" &&
              current.status === "PENDING" &&
              safeCheckout(current.checkoutUrl) && (
                <a
                  className="btn"
                  href={current.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open Stripe Checkout
                </a>
              )}

            <button
              type="button"
              className="btn-secondary"
              disabled={action.busy}
              onClick={() => verify(current)}
            >
              Verify payment
            </button>
          </div>
        )}
      </form>

      {/* Payment history, verification and receipt downloads */}
      <section className="panel space-y-4">
        <h2 className="section-title">Recent payment history</h2>

        <QueryView query={payments}>
          {(records) => (
            <>
              {!records.length && <Empty />}

              {records.map((payment) => (
                <article key={payment.id} className="flex flex-wrap
                  items-center justify-between gap-4 border-t py-4">

                  <div>
                    <p className="font-semibold">{payment.description}</p>

                    <p className="text-sm text-slate-500">
                      {payment.provider} · {money(payment.amountMinor)}
                    </p>

                    <p className="text-xs text-slate-500">
                      {dateTime(payment.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Status value={payment.status} />

                    {payment.provider === "STRIPE" &&
                      payment.status === "PENDING" &&
                      safeCheckout(payment.checkoutUrl) && (
                        <a
                          href={payment.checkoutUrl}
                          className="btn-secondary"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Checkout
                        </a>
                      )}

                    {payment.status === "SUCCEEDED" ? (
                      <button
                        className="btn-secondary"
                        disabled={action.busy}
                        onClick={() => receipt(payment)}
                      >
                        <FileDown size={16} /> Receipt
                      </button>
                    ) : (
                      <button
                        className="btn-secondary"
                        disabled={action.busy}
                        onClick={() => verify(payment)}
                      >
                        Verify
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </>
          )}
        </QueryView>
      </section>
    </div>
  );
}