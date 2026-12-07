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

              {/* Production and operational metrics */}
              <h2 className="section-title">Production — last seven days</h2>

              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {produces("MILK") && (
                  <Stat
                    label="Milk production"
                    value={`${number(production.milkLitres)} L`}
                    icon={Milk}
                  />
                )}
                {produces("EGGS") && (
                  <Stat label="Egg production" value={number(production.eggs)} icon={Egg} />
                )}
                <Stat label="Feed consumption" value={`${number(production.feedKg)} kg`} icon={Wheat} />
                {produces("WOOL") && (
                  <Stat label="Wool production" value={`${number(production.woolKg)} kg`} />
                )}
                <Stat label="Group mortality" value={production.groupDeaths} />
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