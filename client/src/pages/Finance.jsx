import { useState } from "react";
import { Link } from "react-router-dom";

import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";

import Form from "../components/Form";
import { PageHeader, QueryView, Field, Stat, Empty } from "../components/UI";

import { money, dateTime, readable, farmPath } from "../utils/format";

export default function Finance() {
  const { request } = useApp();
  const { farmId, role } = useFarm();

  const [page, setPage] = useState(1);
  const [type, setType] = useState("");

  // Retrieve financial summaries and paginated transactions.
  const base = `/farms/${farmId}/finance`;
  const summary = useQuery(`${base}/summary`);

  const params = new URLSearchParams({ page: String(page) });

  if (type) params.set("type", type);

  const history = useQuery(`${base}/transactions?${params}`);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Farm Finances"
        subtitle="Monitor income, expenditure and recorded cash flow."
      >
        <Link className="btn-secondary" to={farmPath(farmId, "reports")}>
          Financial statement
        </Link>
      </PageHeader>

      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        Payment-provider collections are test transactions.
        Do not use this ledger for real financial decisions.
      </p>

      <QueryView query={summary}>
        {(data) => {
          // Provider collections are already included in total income.
          const chartData = [
            { name: "M-Pesa", value: data.mpesaMinor, color: "#15803d" },
            { name: "Stripe", value: data.stripeMinor, color: "#635bff" },
            {
              name: "Other income",
              value: data.incomeMinor - data.mpesaMinor - data.stripeMinor,
              color: "#d97706",
            },
          ].filter((item) => item.value > 0);

          return (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <Stat label="Recorded income" value={money(data.incomeMinor)} />
                <Stat label="Expenditure" value={money(data.expenseMinor)} />
                <Stat label="Net cash flow" value={money(data.netCashFlowMinor)} />
                <Stat label="M-Pesa test collections" value={money(data.mpesaMinor)} />
                <Stat label="Stripe test collections" value={money(data.stripeMinor)} />
              </div>

              {/* Income distribution chart */}
              <section className="panel">
                <h2 className="section-title">Income distribution</h2>

                {chartData.length ? (
                  <div className="grid items-center gap-4 md:grid-cols-2">
                    <div className="h-64 min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={chartData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={55}
                            outerRadius={100}
                          >
                            {chartData.map((item) => (
                              <Cell key={item.name} fill={item.color} />
                            ))}
                          </Pie>

                          <Tooltip formatter={(value) => money(value)} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="space-y-3">
                      {chartData.map((item) => (
                        <p key={item.name} className="flex justify-between gap-2">
                          <span>{item.name}</span>
                          <strong>{money(item.value)}</strong>
                        </p>
                      ))}
                    </div>
                  </div>
                ) : (
                  <Empty message="No income recorded yet." />
                )}
              </section>
            </>
          );
        }}
      </QueryView>

      {/* Manual ledger entries are restricted to farm owners. */}
      {role === "OWNER" && (
        <Form
          title="Record manual transaction"
          fields={[
            { name: "type", label: "Type", options: ["INCOME", "EXPENSE"] },
            { name: "method", label: "Method", options: ["CASH", "BANK", "OTHER"] },
            {
              name: "amount",
              label: "Amount (KES)",
              inputMode: "decimal",
              pattern: "[0-9]{1,7}([.][0-9]{1,2})?",
            },
            { name: "category", label: "Category", maxLength: 500 },
            { name: "description", label: "Description", maxLength: 500 },
            { name: "reference", label: "Reference", required: false },
          ]}
          initial={{ type: "INCOME", method: "CASH" }}
          onSubmit={(values) =>
            request(`${base}/transactions`, {
              method: "POST",
              body: values,
            })
          }
          onSuccess={() => setPage(1)}
        />
      )}

      {/* Transaction history and server-side pagination */}
      <section className="panel space-y-4">
        <h2 className="section-title">Transaction history</h2>

        <Field label="Filter transactions">
          <select
            className="field max-w-xs"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All transactions</option>
            <option value="INCOME">Income</option>
            <option value="EXPENSE">Expenses</option>
          </select>
        </Field>

        <QueryView query={history}>
          {(data) => (
            <>
              {!data.items.length && <Empty />}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      {["Description", "Type", "Method", "Amount", "Date"]
                        .map((column) => (
                          <th key={column} className="p-3">{column}</th>
                        ))}
                    </tr>
                  </thead>

                  <tbody>
                    {data.items.map((item) => (
                      <tr key={item.id} className="border-b">
                        <td className="p-3">{item.description}</td>
                        <td className="p-3">{readable(item.type)}</td>
                        <td className="p-3">{item.method}</td>

                        <td className={`whitespace-nowrap p-3 font-semibold
                          ${item.type === "INCOME"
                            ? "text-green-700"
                            : "text-red-700"}`}>
                          {item.type === "EXPENSE" ? "-" : ""}
                          {money(item.amountMinor)}
                        </td>

                        <td className="whitespace-nowrap p-3">
                          {dateTime(item.recordedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between">
                <button
                  className="btn-secondary"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>

                <p className="text-sm">Page {page}</p>

                <button
                  className="btn-secondary"
                  disabled={page * 20 >= data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </QueryView>
      </section>
    </div>
  );
}