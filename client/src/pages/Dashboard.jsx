import { useState } from "react";
import { Link } from "react-router-dom";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

import { Brain, FileDown, Milk, Egg, Wheat } from "lucide-react";

import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";

import { PageHeader, QueryView, Stat } from "../components/UI";
import {
  speciesOptions,
  farmSpeciesOptions,
  productionTypes,
} from "../config/livestock";
import { money, number, farmPath, dateTime } from "../utils/format";
import { feedColours } from "../config/feeds";

// Cumulative production types shown on the dashboard.
const TYPES = [
  { value: "MILK", label: "Milk", stat: "Milk production", unit: "L", icon: Milk },
  { value: "EGGS", label: "Eggs", stat: "Egg production", unit: "eggs", icon: Egg },
  { value: "FEED", label: "Feed", stat: "Feed consumption", unit: "kg", icon: Wheat },
  { value: "WOOL", label: "Wool", stat: "Wool production", unit: "kg" },
];

// Compare this week's total with the week before.
function weekChange(current, previous) {
  if (!previous) return current ? "No records the week before" : "No records yet";

  const change = Math.round(((current - previous) / previous) * 100);

  if (change === 0) return "Same as the week before";

  return `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}% vs the week before`;
}

// "2026-12-10" -> "10 Dec"
const shortDate = (value) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));

function ProductionSection({ trends, types }) {
  const [selected, setSelected] = useState(types[0]?.value);

  if (!trends || !types.length) return null;

  const type = types.find((item) => item.value === selected) || types[0];

  // Feed columns are stacked by feed type, largest feed at the bottom.
  const stacked = type.value === "FEED";

  const feedTotals = {};

  for (const day of trends.daily) {
    for (const [feed, kg] of Object.entries(day.feedByType || {})) {
      feedTotals[feed] = (feedTotals[feed] || 0) + kg;
    }
  }

  const feeds = Object.keys(feedTotals).sort(
    (a, b) => feedTotals[b] - feedTotals[a]
  );

  const colours = feedColours(feeds);

  const chartData = trends.daily.map((day) => ({
    date: shortDate(day.date),
    value: day[type.value],
    // Missing feeds stay null so the tooltip leaves them out.
    ...(stacked
      ? Object.fromEntries(
          feeds.map((feed) => [feed, day.feedByType?.[feed] ?? null])
        )
      : {}),
  }));

  const species = trends.bySpecies
    .filter((item) => item[type.value] > 0)
    .sort((a, b) => b[type.value] - a[type.value]);

  const hasRecords = trends.daily.some((day) => day[type.value] > 0);

  return (
    <>
      <h2 className="section-title">Production — last seven days</h2>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {types.map((item) => (
          <Stat
            key={item.value}
            label={item.stat}
            value={`${number(trends.current[item.value])} ${item.unit}`}
            icon={item.icon}
            hint={weekChange(
              trends.current[item.value],
              trends.previous[item.value]
            )}
          />
        ))}
      </div>

      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">Daily production — last 14 days</h2>

          <div className="flex flex-wrap gap-2" role="tablist">
            {types.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={item.value === type.value}
                onClick={() => setSelected(item.value)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  item.value === type.value
                    ? "bg-forest text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {hasRecords ? (
          <div className="mt-5 h-72 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={type.value !== "EGGS"} />
                {stacked && feeds.length ? (
                  <>
                    <Tooltip
                      cursor={{ fill: "#f1f5f9" }}
                      formatter={(value, name) => [`${number(value)} kg`, name]}
                    />
                    <Legend />
                    {feeds.map((feed, index) => (
                      <Bar
                        key={feed}
                        dataKey={feed}
                        name={feed}
                        stackId="feed"
                        fill={colours[feed]}
                        radius={index === feeds.length - 1 ? [4, 4, 0, 0] : 0}
                      />
                    ))}
                  </>
                ) : (
                  <>
                    <Tooltip
                      formatter={(value) => [`${number(value)} ${type.unit}`, type.label]}
                    />
                    <Bar dataKey="value" name={type.label} fill="#153e2b" radius={[4, 4, 0, 0]} />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="mt-5 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
            No {type.label.toLowerCase()} records in the last 14 days.
          </p>
        )}

        {species.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="text-sm font-medium text-slate-700">
              By species — last seven days
            </p>

            <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {species.map((item) => {
                const option = speciesOptions.find(
                  (value) => value.value === item.species
                );

                return (
                  <li
                    key={item.species}
                    className="flex justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm"
                  >
                    <span>{option?.icon} {option?.label || item.species}</span>
                    <span className="font-semibold text-forest">
                      {number(item[type.value])} {type.unit}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

export default function Dashboard() {
  const { farmId, farm } = useFarm();

  const query = useQuery(`/farms/${farmId}/dashboard`);

  // Show a production metric only if one of the farm's species produces it.
  const produces = (type) =>
    farmSpeciesOptions(farm).some((item) =>
      productionTypes[item.value].includes(type)
    );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Farm overview"
        subtitle={`Monitor the performance of ${farm.name}.`}
      >
        <Link className="btn-secondary" to={farmPath(farmId, "reports")}>
          <FileDown size={18} /> Reports
        </Link>
      </PageHeader>

      <QueryView query={query}>
        {(data) => {
          const { production, operations, finances } = data;

          // Transform backend statistics into chart data.
          const chartData = data.population.map((item) => ({
            species: speciesOptions.find(
              (species) => species.value === item.species
            )?.label || item.species,
            individual: item.individualCount,
            grouped: item.groupPopulation,
          }));

          return (
            <>
              {/* Overall farm population */}
              <section className="rounded-2xl bg-forest p-6 text-white">
                <p className="text-sm text-green-200">
                  Total registered livestock
                </p>

                <h2 className="mt-2 text-4xl font-bold">
                  {number(data.totalIndividualAnimals + data.totalGroupAnimals)}
                </h2>

                <p className="mt-2 text-sm text-green-100">
                  {number(data.totalIndividualAnimals)} individual animals
                  {" · "}
                  {number(data.totalGroupAnimals)} grouped animals
                </p>
              </section>

              <section className="grid grid-cols-2 gap-3
                md:grid-cols-3 xl:grid-cols-5">
                {data.population.map((item) => {
                  const species = speciesOptions.find(
                    (value) => value.value === item.species
                  );

                  return (
                    <article className="panel" key={item.species}>
                      <span className="text-4xl">{species?.icon}</span>

                      <p className="mt-2 text-sm text-slate-500">
                        {species?.label}
                      </p>

                      <p className="mt-2 text-3xl font-bold text-forest">
                        {number(item.individualCount + item.groupPopulation)}
                      </p>

                      <p className="text-xs text-slate-500">
                        {item.groupCount} groups
                      </p>
                    </article>
                  );
                })}
              </section>

              {/* Production metrics and daily trends */}
              <ProductionSection
                trends={data.productionTrends}
                types={TYPES.filter((item) =>
                  item.value === "FEED" || produces(item.value)
                )}
              />

              {/* Operational metrics */}
              <h2 className="section-title">Operations</h2>

              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Stat label="Group mortality — last seven days" value={production.groupDeaths} />
                <Stat
                  label="Verified tasks — all time"
                  value={`${operations.verifiedTasks}/${operations.totalTasks}`}
                />
                <Stat label="Pending expenses" value={operations.pendingExpenses} />
                <Stat label="Health dates due" value={operations.healthDatesDue} />
              </div>

              {/* Responsive livestock population chart */}
              <section className="panel">
                <h2 className="section-title">Livestock population</h2>

                <div className="mt-5 h-72 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="species" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Legend />

                      <Bar
                        dataKey="individual"
                        name="Individual animals"
                        stackId="population"
                        fill="#153e2b"
                      />

                      <Bar
                        dataKey="grouped"
                        name="Grouped animals"
                        stackId="population"
                        fill="#86bc8f"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              {/* Recorded financial performance */}
              <h2 className="section-title">Finances — last seven days</h2>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <Stat label="Recorded income" value={money(finances.incomeMinor)} />
                <Stat label="Expenditure" value={money(finances.expenseMinor)} />
                <Stat label="Net cash flow" value={money(finances.netCashFlowMinor)} />
                <Stat label="M-Pesa test collections" value={money(finances.mpesaMinor)} />
                <Stat label="Stripe test collections" value={money(finances.stripeMinor)} />
              </div>

              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                Payment collections are test transactions.
                Recorded cash flow is not formal business profit.
              </p>

              {/* AI assistant shortcut */}
              <section className="rounded-2xl bg-sage p-6 space-y-4">
                <Brain size={36} className="text-growth" />

                <h2 className="section-title">Zizi Assistant</h2>

                <p className="text-sm text-slate-600">
                  Turn your farm records into actionable insights.
                </p>

                <Link className="btn" to={farmPath(farmId, "assistant")}>
                  Ask Zizi Assistant
                </Link>
              </section>

              <p className="text-xs text-slate-500">
                Reporting period starts {dateTime(data.periodStart)}.
                Health dates due do not necessarily represent unresolved appointments.
              </p>
            </>
          );
        }}
      </QueryView>
    </div>
  );
}