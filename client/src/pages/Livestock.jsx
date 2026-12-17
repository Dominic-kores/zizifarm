import { useState } from "react";
import { Link } from "react-router-dom";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";

import Form from "../components/Form";
import BulkRegister from "../components/BulkRegister";
import { PageHeader, Field, QueryView, Empty } from "../components/UI";

import {
  speciesOptions,
  farmSpeciesOptions,
  breeds,
  purposes,
  LEADERS,
} from "../config/livestock";

import { readable, number, farmPath } from "../utils/format";

export default function Livestock({ grouped = false }) {
  const { request } = useApp();
  const { farmId, farm, role } = useFarm();

  // Only the species this farm keeps; selectors hide when there is one.
  const farmSpecies = farmSpeciesOptions(farm);
  const mixed = farmSpecies.length > 1;

  // Registration, filtering and pagination state.
  const [showForm, setShowForm] = useState(false);
  // "single", "batch" (sequential tags) or "csv" (tags from a file).
  const [mode, setMode] = useState("single");
  const [formSpecies, setFormSpecies] = useState(farmSpecies[0].value);
  const [species, setSpecies] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const resource = grouped ? "groups" : "animals";
  const base = `/farms/${farmId}/${resource}`;

  const params = new URLSearchParams();

  if (species) params.set("species", species);

  if (!grouped) {
    params.set("search", search);
    params.set("page", String(page));
  }

  const query = useQuery(`${base}?${params}`);

  // Generate appropriate registration fields for individuals or groups.
  const fields = [
    { name: "name", label: "Name", maxLength: 100 },
    {
      name: grouped ? "code" : "tag",
      label: grouped ? "Group code" : "Animal tag",
      maxLength: 100,
    },
    {
      name: "breed",
      label: "Breed",
      suggestions: breeds[formSpecies],
      maxLength: 100,
    },
    {
      name: "purpose",
      label: "Farming purpose",
      options: purposes[formSpecies],
    },

    ...(grouped
      ? [{
          name: "initialCount",
          label: "Initial population",
          type: "number",
          min: "1",
          max: "1000000",
          step: "1",
        }]
      : [
          {
            name: "sex",
            label: "Sex",
            options: ["FEMALE", "MALE", "UNKNOWN"],
          },
          {
            name: "dateOfBirth",
            label: "Date of birth",
            type: "date",
            required: false,
          },
        ]),
  ];

  // Convert form values into the expected backend payload.
  function registerLivestock(values) {
    return request(base, {
      method: "POST",
      body: {
        ...values,
        species: formSpecies,
        ...(grouped
          ? { initialCount: Number(values.initialCount) }
          : {}),
      },
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={grouped ? "Groups & Batches" : "Individual Animals"}
        subtitle="Register and monitor livestock across your farm."
      >
        {LEADERS.includes(role) && (
          <button className="btn" onClick={() => setShowForm(!showForm)}>
            {showForm ? "Close form" : "Register livestock"}
          </button>
        )}
      </PageHeader>

      {/* Species-specific registration form */}
      {showForm && LEADERS.includes(role) && (
        <div className="space-y-3">
          {!grouped && (
            <div className="flex gap-2" role="group" aria-label="Registration mode">
              {[
                ["single", "One animal"],
                ["batch", "A batch"],
                ["csv", "Upload CSV"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={mode === value ? "btn" : "btn-secondary"}
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {mixed && (
            <div className="panel">
              <Field label="Select farming species">
                <select
                  className="field"
                  value={formSpecies}
                  onChange={(e) => setFormSpecies(e.target.value)}
                >
                  {farmSpecies.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.icon} {item.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          {!grouped && mode !== "single" ? (
            <BulkRegister
              key={`${formSpecies}-${mode}`}
              source={mode === "csv" ? "csv" : "sequence"}
              base={base}
              species={formSpecies}
              onSuccess={() => setPage(1)}
            />
          ) : (
            <Form
              key={formSpecies}
              title={mixed
                ? "Livestock registration"
                : `Register ${farmSpecies[0].label.toLowerCase()}`}
              fields={fields}
              initial={{ purpose: "OTHER", sex: "UNKNOWN" }}
              onSubmit={registerLivestock}
              onSuccess={() => {
                setPage(1);
                setShowForm(false);
              }}
            />
          )}
        </div>
      )}

      {/* Search and species filtering */}
      <section className={`panel grid gap-3
        ${mixed ? "sm:grid-cols-2" : ""}`}>
        <Field label="Search livestock">
          <input
            className="field"
            value={search}
            placeholder="Name, tag, code or breed"
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </Field>

        {mixed && (
          <Field label="Species">
            <select
              className="field"
              value={species}
              onChange={(e) => {
                setSpecies(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All species</option>

              {farmSpecies.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
        )}
      </section>

      <QueryView query={query}>
        {(data) => {
          // Groups return an array; individual animals are paginated.
          const items = grouped
            ? data.filter((item) =>
                `${item.name} ${item.code} ${item.breed}`
                  .toLowerCase()
                  .includes(search.toLowerCase())
              )
            : data.items;

          return (
            <>
              {!items.length && <Empty message="No matching livestock found." />}

              <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => (
                  <Link
                    key={item.id}
                    className="panel space-y-3 hover:border-growth"
                    to={farmPath(farmId, `${resource}/${item.id}`)}
                  >
                    <div className="flex justify-between">
                      <span className="text-4xl">
                        {speciesOptions.find(
                          (value) => value.value === item.species
                        )?.icon}
                      </span>

                      <span className="text-xs text-slate-500">
                        {grouped ? item.code : item.tag}
                      </span>
                    </div>

                    <h2 className="section-title">{item.name}</h2>

                    <p className="text-sm text-slate-500">
                      {item.breed} · {readable(item.purpose)}
                    </p>

                    <p className="font-semibold text-forest">
                      {grouped
                        ? `${number(item.currentCount)} animals`
                        : readable(item.sex)}
                    </p>

                    <p className="text-sm font-medium text-growth">
                      View profile →
                    </p>
                  </Link>
                ))}
              </section>

              {/* Server-side pagination for individual animals */}
              {!grouped && (
                <div className="flex items-center justify-between gap-3">
                  <button
                    className="btn-secondary"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>

                  <p className="text-sm">Page {page} · {data.total} records</p>

                  <button
                    className="btn-secondary"
                    disabled={page * 20 >= data.total}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          );
        }}
      </QueryView>
    </div>
  );
}