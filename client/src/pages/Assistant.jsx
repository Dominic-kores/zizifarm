import { useState } from "react";
import { Brain, Sparkles, FileDown, CheckCircle2 } from "lucide-react";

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
  Empty,
} from "../components/UI";

import { LEADERS, units } from "../config/livestock";
import { readable, dateTime, money } from "../utils/format";
import { downloadPdf } from "../utils/download";
import { plainText } from "../utils/plainText";

// Languages Zizi Assistant can reply in.
const languages = [
  ["en", "English"],
  ["sw", "Kiswahili"],
];

const LANGUAGE_KEY = "zizi-assistant-language";

// Suggested prompts for each AI workflow, per language.
const examples = {
  en: {
    chat: [
      "Summarize my livestock population.",
      "How is my poultry enterprise performing?",
      "Summarize my recorded financial performance.",
    ],
    extract: [
      "Animal CT-001 produced 12 litres of milk.",
      "Group LAYERS-001 produced 420 eggs.",
      "Group PIGS-001 consumed 90 kg of feed.",
    ],
    report: [
      "Generate a weekly farm performance report.",
      "Analyse production, expenses and worker tasks.",
    ],
    finance: [
      "Sold 2 goats to Kamau for 15,000 by M-Pesa QJK7XX12.",
      "Bought 3 bags of dairy meal for 4,800 cash.",
      "Sold 10 trays of eggs for 4,000 cash.",
    ],
  },

  sw: {
    chat: [
      "Nipe muhtasari wa idadi ya mifugo yangu.",
      "Ufugaji wangu wa kuku unaendeleaje?",
      "Nipe muhtasari wa hali ya fedha za shamba langu.",
    ],
    extract: [
      "Ng'ombe CT-001 ametoa lita 12 za maziwa.",
      "Kundi LAYERS-001 limetaga mayai 420.",
      "Kundi PIGS-001 limekula kilo 90 za chakula.",
    ],
    report: [
      "Andaa ripoti ya utendaji wa shamba wiki hii.",
      "Changanua uzalishaji, matumizi na kazi za wafanyakazi.",
    ],
    finance: [
      "Nimeuza mbuzi 2 kwa Kamau kwa 15,000 kwa M-Pesa.",
      "Nimenunua magunia 3 ya chakula cha ng'ombe kwa 4,800 taslimu.",
      "Nimeuza trei 10 za mayai kwa 4,000 taslimu.",
    ],
  },
};

export default function Assistant() {
  const { request } = useApp();
  const { farmId, role } = useFarm();

  const action = useAction();
  const leader = LEADERS.includes(role);

  // Manage AI mode, prompt, response and human confirmation.
  const [mode, setMode] = useState(leader ? "chat" : "extract");
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState(null);
  const [confirmed, setConfirmed] = useState(false);

  // Reply language, remembered on this device between visits.
  const [language, setLanguage] = useState(
    () => localStorage.getItem(LANGUAGE_KEY) === "sw" ? "sw" : "en"
  );

  function chooseLanguage(value) {
    setLanguage(value);
    localStorage.setItem(LANGUAGE_KEY, value);
  }

  const base = `/farms/${farmId}/ai`;
  const history = useQuery(`${base}/insights`);

  const modes = leader
    ? [
        ["chat", "Farm Assistant"],
        ["extract", "Smart Records"],
        ["finance", "Sales & Expenses"],
        ["report", "Farm Report"],
      ]
    : [
        ["extract", "Smart Records"],
        ["finance", "Sales & Expenses"],
      ];

  // Each mode's backend endpoint.
  const endpoints = {
    chat: "chat",
    extract: "extract",
    finance: "extract-finance",
    report: "report",
  };

  const financeDraft = result?.content?.draftType === "FINANCE";

  // Generate an AI response through the authorized backend endpoint.
  async function generate(event) {
    event.preventDefault();

    setResult(null);
    setConfirmed(false);

    const response = await action.run(
      () => request(`${base}/${endpoints[mode]}`, {
        method: "POST",
        body: { prompt, language },
      }),
      { success: "AI response generated" }
    );

    if (response.ok) setResult(response.data);
  }

  // Save a structured production draft only after human confirmation.
  async function confirmDraft() {
    if (!result || result.kind !== "DRAFT" || confirmed) return;

    if (!window.confirm("Confirm that this production record is correct?")) {
      return;
    }

    const draft = result.content;

    const resource = draft.targetType === "GROUP" ? "groups" : "animals";

    const response = await action.run(
      () => request(
        `/farms/${farmId}/${resource}/${draft.targetId}/production`,
        {
          method: "POST",
          body: {
            type: draft.type,
            quantity: draft.quantity,
            notes: "AI-assisted record confirmed by user",
          },
        }
      ),
      { success: "Production record saved" }
    );

    if (response.ok) setConfirmed(true);
  }

  // Save a sales or expense draft only after human confirmation.
  // The server applies the stored, validated draft, not form values.
  async function confirmFinance() {
    if (!financeDraft || confirmed) return;

    const draft = result.content;

    const what = draft.action === "EXPENSE_REQUEST"
      ? "send this expense request to the owner"
      : `record this ${draft.type === "INCOME" ? "sale" : "expense"}` +
        (draft.livestock ? " and update the herd count" : "");

    if (!window.confirm(`Confirm that you want to ${what}?`)) return;

    const response = await action.run(
      () => request(`${base}/drafts/${result.id}/confirm`, {
        method: "POST",
      }),
      {
        success: draft.action === "EXPENSE_REQUEST"
          ? "Expense request sent for approval"
          : "Saved to Finance",
      }
    );

    if (response.ok) setConfirmed(true);
  }

  // Retrieve an existing AI report as an authenticated PDF.
  async function downloadReport(id) {
    await action.run(
      () => downloadPdf(
        request,
        `/farms/${farmId}/reports/ai/${id}.pdf`,
        `zizifarm-ai-report-${id.slice(0, 8)}.pdf`
      ),
      { reload: false, success: "Report download started" }
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Zizi Assistant"
        subtitle="Intelligent farm management powered by Anthropic Claude."
      >
        {/* Reply language switch */}
        <div
          role="group"
          aria-label="Reply language"
          className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1"
        >
          {languages.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={language === value}
              disabled={action.busy}
              onClick={() => chooseLanguage(value)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium
                ${language === value
                  ? "bg-forest text-white"
                  : "text-slate-600 hover:bg-sage"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </PageHeader>

      <section className="rounded-2xl bg-forest p-7 text-white space-y-3">
        <Brain size={42} className="text-green-200" />

        <h2 className="text-2xl font-bold">
          Your intelligent farming companion
        </h2>

        <p className="text-sm text-green-100">
          Ask questions, prepare records and generate farm reports.
        </p>
      </section>

      <Feedback error={action.error} message={action.message} />

      {/* AI operation selector and prompt form */}
      <section className="panel space-y-4">
        <div className="flex flex-wrap gap-2">
          {modes.map(([value, label]) => (
            <button
              key={value}
              disabled={action.busy}
              className={mode === value ? "btn" : "btn-secondary"}
              onClick={() => {
                setMode(value);
                setPrompt("");
                setResult(null);
                setConfirmed(false);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={generate} className="space-y-4">
          <Field label="Enter your farm question or record">
            <textarea
              className="field min-h-36"
              value={prompt}
              maxLength={2000}
              disabled={action.busy}
              required
              onChange={(e) => setPrompt(e.target.value)}
            />
          </Field>

          <p className="text-right text-xs text-slate-500">
            {prompt.length}/2000
          </p>

          <Submit busy={action.busy}>
            <Sparkles size={18} /> Generate response
          </Submit>
        </form>

        <div className="space-y-2">
          <p className="text-sm font-semibold">
            {language === "sw" ? "Jaribu kuuliza:" : "Try asking:"}
          </p>

          {examples[language][mode].map((example) => (
            <button
              key={example}
              disabled={action.busy}
              className="block rounded-xl bg-sage p-3 text-left text-sm"
              onClick={() => setPrompt(example)}
            >
              {example}
            </button>
          ))}
        </div>
      </section>

      {/* Display structured drafts or generated text. */}
      {result && (
        <section className="panel space-y-4">
          <h2 className="section-title">AI-generated response</h2>

          {financeDraft ? (
            <>
              <p className="rounded-xl bg-amber-50 p-3 text-sm">
                {result.content.action === "EXPENSE_REQUEST"
                  ? "Review this draft. Confirming sends an expense " +
                    "request to the owner for approval."
                  : "Review this draft. Nothing has been saved to " +
                    "Finance yet."}
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  [
                    "Record",
                    result.content.action === "EXPENSE_REQUEST"
                      ? "Expense request"
                      : result.content.type === "INCOME"
                        ? "Sale (income)"
                        : "Expense",
                  ],
                  ["Amount", money(result.content.amountMinor)],
                  ["Category", result.content.category],
                  ["Description", result.content.description],
                  ...(result.content.action === "TRANSACTION"
                    ? [
                        ["Payment method", readable(result.content.method)],
                        ["Reference", result.content.reference || "None"],
                      ]
                    : []),
                  ...(result.content.livestock
                    ? [[
                        "Herd change",
                        `${result.content.livestock.movement === "SALE"
                          ? "−" : "+"}${result.content.livestock.count} ` +
                          `${result.content.livestock.targetName} ` +
                          `(${result.content.livestock.identifier})`,
                      ]]
                    : []),
                ].map(([label, value]) => (
                  <article key={label} className="rounded-xl border p-3">
                    <p className="text-xs text-slate-500">{label}</p>
                    <p className="mt-1 font-semibold">{value}</p>
                  </article>
                ))}
              </div>

              {result.content.note && (
                <p className="text-sm text-slate-600">
                  {result.content.note}
                </p>
              )}

              <button
                className="btn"
                disabled={action.busy || confirmed}
                onClick={confirmFinance}
              >
                <CheckCircle2 size={18} />
                {confirmed ? "Saved" : "Confirm and save"}
              </button>
            </>
          ) : result.kind === "DRAFT" ? (
            <>
              <p className="rounded-xl bg-amber-50 p-3 text-sm">
                Review this draft. No production record has been saved yet.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Livestock", result.content.targetName],
                  ["Identifier", result.content.identifier],
                  ["Species", readable(result.content.species)],
                  ["Production", readable(result.content.type)],
                  [
                    "Quantity",
                    `${result.content.quantity} ${units[result.content.unit]}`,
                  ],
                ].map(([label, value]) => (
                  <article key={label} className="rounded-xl border p-3">
                    <p className="text-xs text-slate-500">{label}</p>
                    <p className="mt-1 font-semibold">{value}</p>
                  </article>
                ))}
              </div>

              <button
                className="btn"
                disabled={action.busy || confirmed}
                onClick={confirmDraft}
              >
                <CheckCircle2 size={18} />
                {confirmed ? "Record saved" : "Confirm and save record"}
              </button>
            </>
          ) : (
            <>
              <div className="whitespace-pre-wrap break-words text-sm leading-7">
                {plainText(result.content.text)}
              </div>

              {result.kind === "REPORT" && leader && (
                <button
                  className="btn"
                  disabled={action.busy}
                  onClick={() => downloadReport(result.id)}
                >
                  <FileDown size={17} /> Download report
                </button>
              )}
            </>
          )}

          <p className="border-t pt-3 text-xs text-slate-500">
            Model: {result.model}
            {" · "}Tokens: {result.inputTokens + result.outputTokens}
          </p>
        </section>
      )}

      {/* Persistent AI history stored in PostgreSQL */}
      <section className="panel space-y-4">
        <h2 className="section-title">Recent AI history</h2>

        <QueryView query={history}>
          {(records) => (
            <>
              {!records.length && <Empty />}

              {records.map((item) => (
                <article key={item.id} className="space-y-2 border-t py-3">
                  <p className="font-semibold">{readable(item.kind)}</p>

                  <p className="line-clamp-3 whitespace-pre-wrap text-sm text-slate-600">
                    {plainText(item.content.text) ||
                      (item.content.draftType === "FINANCE"
                        ? `${item.content.type === "INCOME" ? "Sale" : "Expense"}: ` +
                          `${money(item.content.amountMinor)} · ` +
                          `${item.content.description}` +
                          (item.content.confirmedAt ? " (saved)" : " (not saved)")
                        : `${item.content.targetName}: ${item.content.quantity} ${item.content.type}`)}
                  </p>

                  <p className="text-xs text-slate-500">
                    {dateTime(item.createdAt)}
                  </p>

                  {leader && item.kind === "REPORT" && (
                    <button
                      className="btn-secondary"
                      disabled={action.busy}
                      onClick={() => downloadReport(item.id)}
                    >
                      Download PDF
                    </button>
                  )}
                </article>
              ))}
            </>
          )}
        </QueryView>

        <p className="text-xs text-slate-500">
          Review AI recommendations and consult a qualified veterinarian
          for animal health concerns.
        </p>
      </section>
    </div>
  );
}