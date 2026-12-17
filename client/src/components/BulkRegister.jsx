import { useState } from "react";

import { useApp } from "../context/AppContext";
import { useAction } from "../hooks/useAction";

import { Field, Submit, Feedback } from "./UI";

import { breeds, purposes } from "../config/livestock";
import {
  BULK_LIMIT,
  CSV_TEMPLATE,
  generateTags,
  readAnimalCsv,
} from "../utils/bulk";
import { readable } from "../utils/format";

const EMPTY_CSV = { file: "", animals: [], errors: [] };

function downloadTemplate() {
  const url = URL.createObjectURL(
    new Blob([CSV_TEMPLATE], { type: "text/csv" })
  );

  const link = document.createElement("a");
  link.href = url;
  link.download = "animals-template.csv";
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Register many animals at once. Tags come either from a pattern
// (prefix + sequential numbers) or from a CSV file, which may also give
// each animal its own name, breed, sex, purpose and birth date. The
// shared details fill whatever a row leaves blank, and a missing name
// defaults to the tag.
export default function BulkRegister({ base, species, onSuccess }) {
  const { request } = useApp();
  const action = useAction();

  const [source, setSource] = useState("sequence");

  const [values, setValues] = useState({
    prefix: "",
    start: "1",
    count: "",
    breed: "",
    purpose: "OTHER",
    sex: "UNKNOWN",
    dateOfBirth: "",
  });

  const [csv, setCsv] = useState(EMPTY_CSV);

  // Bumped to clear the file input after a successful upload.
  const [fileKey, setFileKey] = useState(0);

  const [rowErrors, setRowErrors] = useState([]);

  const start = Number(values.start);
  const count = Number(values.count);

  const sequenceValid =
    values.prefix.trim() &&
    Number.isInteger(start) && start >= 0 &&
    Number.isInteger(count) && count >= 1 && count <= BULK_LIMIT;

  // Each entry: { tag, and optionally name, breed, sex, purpose, dateOfBirth }.
  const rows = source === "csv"
    ? (csv.errors.length ? [] : csv.animals)
    : sequenceValid
      ? generateTags(values.prefix.trim(), start, count)
        .map((tag) => ({ tag }))
      : [];

  // The shared breed is only needed for rows that do not give one.
  const breedNeeded = rows.length === 0 || rows.some((row) => !row.breed);

  const ready =
    rows.length > 0 && (!breedNeeded || values.breed.trim());

  const set = (name) => (event) =>
    setValues({ ...values, [name]: event.target.value });

  async function handleFile(event) {
    const file = event.target.files[0];

    setRowErrors([]);
    action.setError("");

    if (!file) {
      setCsv(EMPTY_CSV);
      return;
    }

    const text = await file.text();

    setCsv({
      file: file.name,
      ...readAnimalCsv(text, species, purposes[species]),
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!ready) return;

    setRowErrors([]);

    // "line" is only for local error messages; the server rejects it.
    // eslint-disable-next-line no-unused-vars
    const animals = rows.map(({ line, ...row }) => ({
      species,
      breed: values.breed,
      purpose: values.purpose,
      sex: values.sex,
      ...(values.dateOfBirth
        ? { dateOfBirth: values.dateOfBirth }
        : {}),
      ...row,
      name: row.name || row.tag,
    }));

    const result = await action.run(
      async () => {
        try {
          return await request(`${base}/bulk`, {
            method: "POST",
            body: { animals },
          });
        } catch (error) {
          // Show every rejected row, not just the first.
          if (error.details?.some((detail) => detail.row)) {
            setRowErrors(error.details);
          }

          throw error;
        }
      },
      { success: `${animals.length} animals registered` }
    );

    if (result.ok) {
      if (source === "csv") {
        setCsv(EMPTY_CSV);
        setFileKey((key) => key + 1);
      } else {
        // Continue numbering where this batch ended.
        setValues({ ...values, start: String(start + count) });
      }

      onSuccess?.(result.data);
    }
  }

  return (
    <form className="panel space-y-4" onSubmit={handleSubmit}>
      <h2 className="section-title">Register a batch</h2>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Tag source">
        <button
          type="button"
          className={source === "sequence" ? "btn" : "btn-secondary"}
          aria-pressed={source === "sequence"}
          onClick={() => setSource("sequence")}
        >
          Number them for me
        </button>
        <button
          type="button"
          className={source === "csv" ? "btn" : "btn-secondary"}
          aria-pressed={source === "csv"}
          onClick={() => setSource("csv")}
        >
          Upload a CSV
        </button>
      </div>

      <p className="text-sm text-slate-500">
        {source === "csv"
          ? "Each row of the file is one animal. Only the tag column is required; blank cells use the details below."
          : "All animals share the details below and get sequential tags."}{" "}
        Up to {BULK_LIMIT} at a time. Nothing is saved if any tag is
        already taken.
      </p>

      <Feedback error={action.error} message={action.message} />

      {rowErrors.length > 1 && (
        <ul className="max-h-40 list-disc overflow-y-auto pl-6
          text-sm text-red-800">
          {rowErrors.map((error) => (
            <li key={error.row}>{error.message}</li>
          ))}
        </ul>
      )}

      {source === "csv" ? (
        <fieldset disabled={action.busy} className="space-y-3">
          <Field label="CSV file">
            <input
              key={fileKey}
              className="field"
              type="file"
              accept=".csv,text/csv"
              onChange={handleFile}
            />
          </Field>

          <p className="text-xs text-slate-500">
            Columns: <strong>tag</strong> (or code), and optionally name,
            breed, sex (male/female), purpose and date_of_birth
            (YYYY-MM-DD or DD/MM/YYYY). A file with just one column of
            tags also works.{" "}
            <button
              type="button"
              className="font-medium text-growth underline"
              onClick={downloadTemplate}
            >
              Download a template
            </button>
          </p>

          {csv.errors.length > 0 && (
            <div role="alert" className="rounded-xl bg-red-50 p-3
              text-sm text-red-800">
              <p className="font-medium">
                Fix these in {csv.file} and choose it again:
              </p>
              <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-6">
                {csv.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}

          {rows.length > 0 && (
            <div className="max-h-64 overflow-auto rounded-xl border
              border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr>
                    {["Tag", "Name", "Breed", "Sex", "Purpose", "Born"]
                      .map((heading) => (
                        <th key={heading} className="px-3 py-2 font-medium">
                          {heading}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.tag} className="border-t border-slate-100">
                      <td className="px-3 py-1.5 font-medium">{row.tag}</td>
                      <td className="px-3 py-1.5">{row.name || row.tag}</td>
                      <td className="px-3 py-1.5">{row.breed || values.breed}</td>
                      <td className="px-3 py-1.5">{readable(row.sex || values.sex)}</td>
                      <td className="px-3 py-1.5">{readable(row.purpose || values.purpose)}</td>
                      <td className="px-3 py-1.5">{row.dateOfBirth || values.dateOfBirth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </fieldset>
      ) : (
        <fieldset
          disabled={action.busy}
          className="grid gap-4 md:grid-cols-3"
        >
          <Field label="Tag prefix">
            <input
              className="field"
              value={values.prefix}
              onChange={set("prefix")}
              placeholder="e.g. SHP-"
              maxLength={90}
              required
            />
          </Field>

          <Field label="First number">
            <input
              className="field"
              type="number"
              min="0"
              step="1"
              value={values.start}
              onChange={set("start")}
              required
            />
          </Field>

          <Field label="Number of animals">
            <input
              className="field"
              type="number"
              min="1"
              max={BULK_LIMIT}
              step="1"
              value={values.count}
              onChange={set("count")}
              required
            />
          </Field>
        </fieldset>
      )}

      {source === "csv" && (
        <h3 className="text-sm font-medium text-slate-700">
          Defaults for blank cells
        </h3>
      )}

      <fieldset
        disabled={action.busy}
        className="grid gap-4 md:grid-cols-2"
      >
        <Field label={breedNeeded ? "Breed" : "Breed (every row has one)"}>
          <input
            className="field"
            list="bulk-breeds"
            value={values.breed}
            onChange={set("breed")}
            maxLength={100}
            required={breedNeeded}
          />
          <datalist id="bulk-breeds">
            {breeds[species].map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </Field>

        <Field label="Farming purpose">
          <select
            className="field"
            value={values.purpose}
            onChange={set("purpose")}
            required
          >
            {purposes[species].map((item) => (
              <option key={item} value={item}>{readable(item)}</option>
            ))}
          </select>
        </Field>

        <Field label="Sex">
          <select
            className="field"
            value={values.sex}
            onChange={set("sex")}
          >
            {["FEMALE", "MALE", "UNKNOWN"].map((item) => (
              <option key={item} value={item}>{readable(item)}</option>
            ))}
          </select>
        </Field>

        <Field label="Date of birth (optional)">
          <input
            className="field"
            type="date"
            value={values.dateOfBirth}
            onChange={set("dateOfBirth")}
          />
        </Field>
      </fieldset>

      {rows.length > 0 && (
        <p className="text-sm text-slate-600">
          Will register <strong>{rows.length}</strong>{" "}
          {rows.length === 1 ? "animal" : "animals"}:{" "}
          <strong>{rows[0].tag}</strong>
          {rows.length > 1 && <> to <strong>{rows.at(-1).tag}</strong></>}
        </p>
      )}

      <Submit busy={action.busy} disabled={!ready}>
        Register {rows.length || ""} animals
      </Submit>
    </form>
  );
}
