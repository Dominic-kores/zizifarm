import { FileText, FileDown, Wallet, Brain, Receipt } from "lucide-react";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";
import { useAction } from "../hooks/useAction";

import { PageHeader, Feedback, QueryView, Empty } from "../components/UI";
import { downloadPdf } from "../utils/download";
import { money, dateTime } from "../utils/format";
import { plainText } from "../utils/plainText";

export default function Reports() {
  const { request } = useApp();
  const { farmId } = useFarm();

  const action = useAction();

  const base = `/farms/${farmId}`;
  const insights = useQuery(`${base}/ai/insights`);
  const payments = useQuery(`${base}/payments`);

  // Available standard report documents.
  const documents = [
    {
      title: "Farm Performance Report",
      icon: FileText,
      description: "Population, production, health and operational statistics.",
      endpoint: `${base}/reports/farm.pdf`,
      filename: "zizifarm-performance-report.pdf",
    },
    {
      title: "Financial Statement",
      icon: Wallet,
      description: "Recorded income, expenditure and payment collections.",
      endpoint: `${base}/reports/finance.pdf`,
      filename: "zizifarm-financial-statement.pdf",
    },
  ];

  // Shared authenticated document download operation.
  async function download(endpoint, filename) {
    await action.run(
      () => downloadPdf(request, endpoint, filename),
      { reload: false, success: "PDF download started" }
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Documents"
        subtitle="Download authorized farm records as PDF documents."
      />

      <Feedback error={action.error} message={action.message} />

      {/* Standard farm and financial reports */}
      <section className="grid gap-4 md:grid-cols-2">
        {documents.map(({ title, icon: Icon, description, endpoint, filename }) => (
          <article key={title} className="panel space-y-4">
            <Icon size={40} className="text-growth" />

            <h2 className="section-title">{title}</h2>

            <p className="text-sm text-slate-500">{description}</p>

            <button
              className="btn"
              disabled={action.busy}
              onClick={() => download(endpoint, filename)}
            >
              <FileDown size={18} /> Download PDF
            </button>
          </article>
        ))}
      </section>

      {/* Saved Claude AI reports */}
      <section className="panel space-y-4">
        <h2 className="section-title flex items-center gap-2">
          <Brain size={23} /> My saved AI reports
        </h2>

        <QueryView query={insights}>
          {(records) => {
            const reports = records.filter((item) => item.kind === "REPORT");

            return (
              <>
                {!reports.length && (
                  <Empty message="Generate an AI farm report first." />
                )}

                {reports.map((report) => (
                  <article key={report.id} className="flex flex-wrap
                    items-center justify-between gap-4 border-t py-4">

                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">AI farm analysis</p>

                      <p className="line-clamp-2 text-sm text-slate-500">
                        {plainText(report.content.text)}
                      </p>

                      <p className="mt-2 text-xs text-slate-500">
                        {dateTime(report.createdAt)} · {report.model}
                      </p>
                    </div>

                    <button
                      className="btn-secondary"
                      disabled={action.busy}
                      onClick={() => download(
                        `${base}/reports/ai/${report.id}.pdf`,
                        `ai-report-${report.id.slice(0, 8)}.pdf`
                      )}
                    >
                      Download PDF
                    </button>
                  </article>
                ))}
              </>
            );
          }}
        </QueryView>
      </section>

      {/* Receipts are available only for verified payments. */}
      <section className="panel space-y-4">
        <h2 className="section-title flex items-center gap-2">
          <Receipt size={23} /> Verified payment receipts
        </h2>

        <p className="text-sm text-slate-500">
          Test payment receipts are not proof of live settlement.
        </p>

        <QueryView query={payments}>
          {(records) => {
            const verified = records.filter(
              (item) => item.status === "SUCCEEDED"
            );

            return (
              <>
                {!verified.length && <Empty message="No verified payments." />}

                {verified.map((payment) => (
                  <article key={payment.id} className="flex flex-wrap
                    items-center justify-between gap-4 border-t py-4">

                    <div>
                      <p className="font-semibold">{payment.description}</p>

                      <p className="text-sm text-slate-500">
                        {payment.provider} · {money(payment.amountMinor)}
                      </p>
                    </div>

                    <button
                      className="btn-secondary"
                      disabled={action.busy}
                      onClick={() => download(
                        `${base}/reports/receipts/${payment.id}.pdf`,
                        `receipt-${payment.id.slice(0, 8)}.pdf`
                      )}
                    >
                      Download receipt
                    </button>
                  </article>
                ))}
              </>
            );
          }}
        </QueryView>
      </section>
    </div>
  );
}