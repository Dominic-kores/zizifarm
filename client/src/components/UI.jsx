import {
  LoaderCircle,
  Inbox,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

import { readable } from "../utils/format";

// Shared page heading with optional action buttons.
export function PageHeader({ title, subtitle, children }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="page-title">{title}</h1>

        {subtitle && (
          <p className="mt-1 text-sm text-slate-500">
            {subtitle}
          </p>
        )}
      </div>

      {children}
    </header>
  );
}

// Standard loading and empty states.
export function Loading() {
  return (
    <div role="status" className="flex items-center justify-center
      gap-2 py-10 text-slate-500">
      <LoaderCircle className="animate-spin" size={22} />
      Loading...
    </div>
  );
}

export function Empty({ message = "No records found." }) {
  return (
    <div className="panel flex flex-col items-center gap-3 py-10
      text-slate-500">
      <Inbox size={32} />
      <p className="text-sm">{message}</p>
    </div>
  );
}

// Consistent API success and error messages.
export function Feedback({ error, message }) {
  return (
    <>
      {error && (
        <div role="alert" className="flex items-start gap-2
          rounded-xl bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      {message && !error && (
        <div role="status" className="flex items-start gap-2
          rounded-xl bg-green-50 p-3 text-sm text-green-800">
          <CheckCircle2 size={18} className="shrink-0" />
          {message}
        </div>
      )}
    </>
  );
}

// Reusable dashboard statistic card.
export function Stat({ label, value, icon: Icon, hint }) {
  return (
    <article className="panel">
      <div className="flex justify-between gap-2">
        <p className="text-sm text-slate-500">{label}</p>
        {Icon && <Icon size={20} className="text-growth" />}
      </div>

      <p className="mt-3 break-words text-2xl font-bold text-forest">
        {value}
      </p>

      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </article>
  );
}

// Map backend statuses to recognizable interface colours.
export function Status({ value }) {
  const styles = {
    SUCCEEDED: "bg-green-100 text-green-800",
    VERIFIED: "bg-green-100 text-green-800",
    APPROVED: "bg-green-100 text-green-800",
    PENDING: "bg-amber-100 text-amber-800",
    SUBMITTED: "bg-blue-100 text-blue-800",
    FAILED: "bg-red-100 text-red-800",
    REJECTED: "bg-red-100 text-red-800",
    UNKNOWN: "bg-slate-200 text-slate-700",
  };

  return (
    <span className={`inline-block rounded-full px-3 py-1
      text-xs font-semibold
      ${styles[value] || "bg-slate-100 text-slate-700"}`}>
      {readable(value)}
    </span>
  );
}

// Accessible input wrapper and submit button.
export function Field({ label, children }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700">
        {label}
      </span>
      {children}
    </label>
  );
}

export function Submit({ busy, disabled = false, children }) {
  return (
    <button
      type="submit"
      className="btn"
      disabled={busy || disabled}
    >
      {busy && <LoaderCircle className="animate-spin" size={16} />}
      {busy ? "Processing..." : children}
    </button>
  );
}

// Display API results without repeating loading and error logic.
export function QueryView({ query, children }) {
  if (query.error) {
    return <Feedback error={query.error} />;
  }

  if (query.data === null) {
    return query.loading ? <Loading /> : null;
  }

  return children(query.data);
}