import { useState } from "react";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";

import Form from "../components/Form";
import { PageHeader, QueryView, Status, Empty } from "../components/UI";
import { money, dateTime } from "../utils/format";

// Individual expense request and owner approval controls.
function ExpenseCard({ expense, base }) {
  const { user, request } = useApp();
  const { farmId, role } = useFarm();

  const [reviewing, setReviewing] = useState(false);
  const [recording, setRecording] = useState(false);

  return (
    <article className="panel space-y-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{expense.description}</h3>
        <Status value={expense.status} />
      </div>

      <p className="text-2xl font-bold text-forest">
        {money(expense.amountMinor)}
      </p>

      <p className="text-sm text-slate-500">
        Requested by {expense.requester?.name}
      </p>

      <p className="text-xs text-slate-500">
        {dateTime(expense.createdAt)}
      </p>

      {/* Require owner credentials before approving expenditure. */}
      {role === "OWNER" &&
        expense.status === "PENDING" &&
        expense.requestedBy !== user.id && (
          <>
            <button
              className="btn-secondary"
              onClick={() => setReviewing(!reviewing)}
            >
              {reviewing ? "Cancel review" : "Review expense"}
            </button>

            {reviewing && (
              <Form
                title="Confirm decision"
                fields={[
                  {
                    name: "status",
                    label: "Decision",
                    options: ["APPROVED", "REJECTED"],
                  },
                  {
                    name: "credential",
                    label: "Password or PIN",
                    type: "password",
                    autoComplete: "current-password",
                    maxLength: 72,
                  },
                ]}
                onSubmit={(values) =>
                  request(`${base}/expenses/${expense.id}`, {
                    method: "PATCH",
                    body: values,
                  })
                }
                onSuccess={() => setReviewing(false)}
                submitLabel="Confirm decision"
              />
            )}
          </>
        )}

      {/* Record expenditure only after an external payment occurs. */}
      {expense.transaction ? (
        <p className="text-sm font-semibold text-growth">
          Completed expenditure recorded.
        </p>
      ) : role === "OWNER" && expense.status === "APPROVED" && (
        <>
          <button
            className="btn-secondary"
            onClick={() => setRecording(!recording)}
          >
            {recording ? "Cancel" : "Record completed payment"}
          </button>

          {recording && (
            <Form
              title="Record external payment"
              fields={[
                {
                  name: "method",
                  label: "Payment method",
                  options: ["CASH", "BANK", "MPESA", "STRIPE", "OTHER"],
                },
                {
                  name: "reference",
                  label: "Payment reference",
                  maxLength: 100,
                },
              ]}
              onSubmit={(values) =>
                request(
                  `/farms/${farmId}/finance/expenses/${expense.id}/record-payment`,
                  { method: "POST", body: values }
                )
              }
              onSuccess={() => setRecording(false)}
            >
              <p className="text-sm text-slate-500">
                This records a completed payment. It does not send money.
              </p>
            </Form>
          )}
        </>
      )}
    </article>
  );
}

export default function Expenses() {
  const { request } = useApp();
  const { farmId } = useFarm();

  const base = `/farms/${farmId}/owner`;
  const expenses = useQuery(`${base}/expenses`);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expense Management"
        subtitle="Request, approve and track operational expenditure."
      />

      {/* Submit decimal currency strings to the backend. */}
      <Form
        title="Request an expense"
        fields={[
          {
            name: "description",
            label: "Expense description",
            placeholder: "Purchase animal feed",
            maxLength: 500,
          },
          {
            name: "amount",
            label: "Amount (KES)",
            inputMode: "decimal",
            pattern: "[0-9]{1,7}([.][0-9]{1,2})?",
          },
        ]}
        onSubmit={(values) =>
          request(`${base}/expenses`, {
            method: "POST",
            body: values,
          })
        }
        submitLabel="Request approval"
      />

      <QueryView query={expenses}>
        {(records) => (
          <>
            {!records.length && <Empty />}

            <section className="grid items-start gap-4 xl:grid-cols-2">
              {records.map((expense) => (
                <ExpenseCard key={expense.id} expense={expense} base={base} />
              ))}
            </section>
          </>
        )}
      </QueryView>
    </div>
  );
}