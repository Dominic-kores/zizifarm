import { useState } from "react";

import { useApp } from "../context/AppContext";
import { useAction } from "../hooks/useAction";

import { Field, Submit, Feedback } from "./UI";

import { breeds, purposes } from "../config/livestock";
import { BULK_LIMIT, generateTags } from "../utils/bulk";
import { readable } from "../utils/format";

// Register many similar animals at once: shared details plus a tag
// pattern. Each animal's name defaults to its tag and can be edited later.
export default function BulkRegister({ base, species, onSuccess }) {
  const { request } = useApp();
  const action = useAction();

  const [values, setValues] = useState({
    prefix: "",
    start: "1",
    count: "",
    breed: "",
    purpose: "OTHER",
    sex: "UNKNOWN",
    dateOfBirth: "",
  });

  const [rowErrors, setRowErrors] = useState([]);

  const start = Number(values.start);
  const count = Number(values.count);

  const valid =
    values.prefix.trim() &&
    Number.isInteger(start) && start >= 0 &&
    Number.isInteger(count) && count >= 1 && count <= BULK_LIMIT;

  const tags = valid
    ? generateTags(values.prefix.trim(), start, count)
    : [];

  const set = (name) => (event) =>
    setValues({ ...values, [name]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();

    if (!valid) return;

    setRowErrors([]);

    const shared = {
      species,
      breed: values.breed,
      purpose: values.purpose,
      sex: values.sex,
      ...(values.dateOfBirth
        ? { dateOfBirth: values.dateOfBirth }
        : {}),
    };

    const result = await action.run(
      async () => {
        try {
          return await request(`${base}/bulk`, {
            method: "POST",
            body: {
              animals: tags.map((tag) => ({ ...shared, tag, name: tag })),
            },
          });
        } catch (error) {
          // Show every rejected row, not just the first.
          if (error.details?.some((detail) => detail.row)) {
            setRowErrors(error.details);
          }

          throw error;
        }
      },
      { success: `${count} animals registered` }
    );

    if (result.ok) {
      // Continue numbering where this batch ended.
      setValues({ ...values, start: String(start + count) });
      onSuccess?.(result.data);
    }
  }

  return (
    <form className="panel space-y-4" onSubmit={handleSubmit}>
      <h2 className="section-title">Register a batch</h2>

      <p className="text-sm text-slate-500">
        All animals share the details below and get sequential tags.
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

      <fieldset
        disabled={action.busy}
        className="grid gap-4 md:grid-cols-2"
      >
        <Field label="Breed">
          <input
            className="field"
            list="bulk-breeds"
            value={values.breed}
            onChange={set("breed")}
            maxLength={100}
            required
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

      {tags.length > 0 && (
        <p className="text-sm text-slate-600">
          Will register <strong>{tags.length}</strong>{" "}
          {tags.length === 1 ? "animal" : "animals"}:{" "}
          <strong>{tags[0]}</strong>
          {tags.length > 1 && <> to <strong>{tags.at(-1)}</strong></>}
        </p>
      )}

      <Submit busy={action.busy} disabled={!valid}>
        Register {tags.length || ""} animals
      </Submit>
    </form>
  );
}
