import { useState } from "react";
import { Wheat } from "lucide-react";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";

import Form from "../components/Form";
import { PageHeader, QueryView, Stat, Empty } from "../components/UI";
import { ProductionRecord, EDIT_WINDOW } from "../components/RecordForms";

import { STAFF, LEADERS, speciesOptions } from "../config/livestock";
import { number } from "../utils/format";

// Common feeds on Kenyan livestock farms. Any other name can be typed.
const FEEDS = [
  "Dairy meal",
  "Hay",
  "Napier grass",
  "Silage",
  "Maize germ",
  "Mineral lick",
  "Chick mash",
  "Growers mash",
  "Layers mash",
  "Broiler starter",
  "Broiler finisher",
  "Pig creep feed",
  "Sow and weaner meal",
  "Pig finisher",
];

const icon = (species) =>
  speciesOptions.find((item) => item.value === species)?.icon || "";

function weekChange(current, previous) {
  if (!previous) return current ? "No records the week before" : "No records yet";

  const change = Math.round(((current - previous) / previous) * 100);

  if (change === 0) return "Same as the week before";

  return `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}% vs the week before`;
}

export default function Feeds() {
  const { request, user } = useApp();
  const { farmId, role } = useFarm();

  const base = `/farms/${farmId}`;
  const query = useQuery(`${base}/feeds`);

  // Time the page was opened; the server makes the final check.
  const [now] = useState(() => Date.now());

  // Leaders edit any record; workers their own for 24 hours.
  const canEdit = (record) =>
    LEADERS.includes(role) ||
    (role === "WORKER" &&
      record.recordedBy === user?.id &&
      now - new Date(record.createdAt).getTime() < EDIT_WINDOW);

  // Feed records are FEED production records on a group or animal.
  function saveFeed(values) {
    const [kind, id] = values.target.split(":");

    const notes = [values.feed, values.notes].filter(Boolean).join(" — ");

    return request(`${base}/${kind === "group" ? "groups" : "animals"}/${id}/production`, {
      method: "POST",
      body: {
        type: "FEED",
        quantity: Number(values.quantity),
        ...(notes ? { notes: notes.slice(0, 500) } : {}),
      },
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feeds"
        subtitle="Record and track feed consumption across the farm."
      />

      <QueryView query={query}>
        {({ totals, byTarget, records, targets }) => {
          const options = [
            ...targets.groups.map((item) => ({
              value: `group:${item.id}`,
              label: `${icon(item.species)} ${item.name} (${item.code}) · ${number(item.currentCount)} animals`,
            })),
            ...targets.animals.map((item) => ({
              value: `animal:${item.id}`,
              label: `${icon(item.species)} ${item.name} (${item.tag})`,
            })),
          ];

          return (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <Stat label="Feed used today" value={`${number(totals.today)} kg`} icon={Wheat} />
                <Stat
                  label="Last seven days"
                  value={`${number(totals.week)} kg`}
                  hint={weekChange(totals.week, totals.previousWeek)}
                />
                <Stat
                  label="Daily average — last seven days"
                  value={`${number(Math.round((totals.week / 7) * 10) / 10)} kg`}
                />
              </div>

              {STAFF.includes(role) && (
                options.length ? (
                  <Form
                    title="Record feed consumption"
                    submitLabel="Save feed record"
                    successMessage="Feed record saved"
                    fields={[
                      { name: "target", label: "Group or animal", options },
                      {
                        name: "feed",
                        label: "Feed type",
                        suggestions: FEEDS,
                        maxLength: 80,
                        placeholder: "e.g. Layers mash",
                        required: false,
                      },
                      {
                        name: "quantity",
                        label: "Quantity (kg)",
                        type: "number",
                        min: "0",
                        max: "10000000",
                        step: "0.001",
                      },
                      {
                        name: "notes",
                        label: "Notes",
                        type: "textarea",
                        maxLength: 400,
                        required: false,
                      },
                    ]}
                    onSubmit={saveFeed}
                  />
                ) : (
                  <p className="panel text-sm text-slate-500">
                    Register a group or an animal before recording feed.
                  </p>
                )
              )}

              <section className="panel space-y-3">
                <h2 className="section-title">By group or animal — last seven days</h2>

                {!byTarget.length && <Empty />}

                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {byTarget.map((item) => (
                    <li
                      key={item.id}
                      className="flex justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm"
                    >
                      <span>{icon(item.species)} {item.label}</span>
                      <span className="font-semibold text-forest">
                        {number(item.kg)} kg
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="panel space-y-3">
                <h2 className="section-title">Feed history — last 14 days</h2>

                {!records.length && <Empty />}

                {records.map((record) => (
                  <ProductionRecord
                    key={record.id}
                    record={{ ...record, type: "FEED", unit: "KILOGRAMS" }}
                    heading={`${icon(record.target.species)} ${record.target.label}`}
                    byline={`by ${record.recordedByName}`}
                    path={`${base}/${record.target.kind === "group" ? "groups" : "animals"}/${record.target.id}/production/${record.id}`}
                    canEdit={canEdit(record)}
                  />
                ))}
              </section>
            </>
          );
        }}
      </QueryView>
    </div>
  );
}
