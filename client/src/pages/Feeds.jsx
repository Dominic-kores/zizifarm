import { Wheat } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

// Fixed colours for the main feeds.
const FEED_COLORS = {
  Hay: "#16a34a", // green
  Silage: "#8b5a2b", // brown
  "Dairy meal": "#2563eb", // blue
  "Not specified": "#94a3b8", // grey
};

// Other feeds take the next free colour from this list.
const OTHER_COLORS = [
  "#d97706", // amber
  "#9333ea", // purple
  "#0d9488", // teal
  "#db2777", // pink
  "#ca8a04", // mustard
  "#dc2626", // red
  "#4f46e5", // indigo
  "#65a30d", // lime
];

// Give every feed type on the page a stable colour.
function colourMap(types) {
  const colours = {};
  let next = 0;

  for (const type of types) {
    colours[type] =
      FEED_COLORS[type] || OTHER_COLORS[next++ % OTHER_COLORS.length];
  }

  return colours;
}

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";

import Form from "../components/Form";
import { PageHeader, QueryView, Stat, Empty } from "../components/UI";
import { ProductionRecord } from "../components/RecordForms";

import { STAFF, speciesOptions } from "../config/livestock";
import { number } from "../utils/format";

const icon = (species) =>
  speciesOptions.find((item) => item.value === species)?.icon || "";

function change(current, previous, period) {
  if (!previous) return current ? `No records the ${period} before` : "No records yet";

  const percent = Math.round(((current - previous) / previous) * 100);

  if (percent === 0) return `Same as the ${period} before`;

  return `${percent > 0 ? "▲" : "▼"} ${Math.abs(percent)}% vs the ${period} before`;
}

// "2026-12-10" -> "10 Dec"
const shortDate = (value) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));

// 30-day feed analytics: trend, month comparison and feed types.
function FeedAnalytics({ analytics }) {
  const { daily, month, byType } = analytics;

  // Largest feeds first, so they sit at the bottom of each column.
  const types = byType.map((item) => item.feed);
  const colours = colourMap(types);

  const chartData = daily.map((day) => ({
    date: shortDate(day.date),
    // Missing feeds stay null so the tooltip leaves them out.
    ...Object.fromEntries(types.map((type) => [type, day.byType[type] ?? null])),
  }));

  const largest = byType[0]?.kg || 1;

  return (
    <section className="panel space-y-5">
      <h2 className="section-title">Feed analytics — last 30 days</h2>

      <div className="grid gap-3 sm:grid-cols-2">
        <Stat
          label="Feed used — last 30 days"
          value={`${number(month.current)} kg`}
          hint={change(month.current, month.previous, "30 days")}
        />
        <Stat
          label="Daily average — last 30 days"
          value={`${number(Math.round(month.dailyAverage * 10) / 10)} kg`}
        />
      </div>

      {month.current > 0 ? (
        <div className="h-72 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} minTickGap={16} />
              <YAxis />
              <Tooltip
                cursor={{ fill: "#f1f5f9" }}
                formatter={(value, name) => [`${number(value)} kg`, name]}
              />
              <Legend />
              {types.map((type, index) => (
                <Bar
                  key={type}
                  dataKey={type}
                  name={type}
                  stackId="feed"
                  fill={colours[type]}
                  radius={index === types.length - 1 ? [4, 4, 0, 0] : 0}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
          No feed records in the last 30 days.
        </p>
      )}

      {byType.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-700">By feed type</p>

          {byType.map((item) => (
            <div key={item.feed} className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="flex items-center gap-2">
                  <span
                    className="inline-block h-3 w-3 rounded-sm"
                    style={{ backgroundColor: colours[item.feed] }}
                  />
                  {item.feed}
                </span>
                <span className="font-semibold text-forest">
                  {number(item.kg)} kg
                  <span className="ml-2 font-normal text-slate-500">
                    {Math.round((item.kg / month.current) * 100)}%
                  </span>
                </span>
              </div>

              <div className="h-2 rounded-full bg-slate-100">
                <div
                  className="h-2 rounded-full"
                  style={{
                    width: `${(item.kg / largest) * 100}%`,
                    backgroundColor: colours[item.feed],
                  }}
                />
              </div>
            </div>
          ))}

          <p className="text-xs text-slate-500">
            Feed type comes from the feed chosen when recording.
            Records without one are shown as "Not specified".
          </p>
        </div>
      )}
    </section>
  );
}

export default function Feeds() {
  const { request } = useApp();
  const { farmId, role } = useFarm();

  const base = `/farms/${farmId}`;
  const query = useQuery(`${base}/feeds`);

  // Owners, managers and workers can all correct feed records.
  const canEdit = STAFF.includes(role);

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
        {({ totals, byTarget, records, targets, analytics, feedTypes }) => {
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
                  hint={change(totals.week, totals.previousWeek, "week")}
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
                        suggestions: feedTypes,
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

              <FeedAnalytics analytics={analytics} />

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
                      <span className="text-right">
                        <span className="block font-semibold text-forest">
                          {number(item.kg)} kg
                        </span>
                        <span className="block text-xs text-slate-500">
                          {number(item.perHeadDaily)} kg
                          {item.kind === "group" ? " per animal" : ""} per day
                        </span>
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
                    canEdit={canEdit}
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
