import { Link } from "react-router-dom";
import { Globe2, ClipboardCheck, Wallet, Users, Brain } from "lucide-react";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";

import { PageHeader, QueryView, Stat, Empty } from "../components/UI";
import { farmPath, dateTime } from "../utils/format";

export default function RemoteOwner() {
  const { connected } = useApp();
  const { farmId, farm } = useFarm();

  // Retrieve operational statistics and persisted activities.
  const summary = useQuery(`/farms/${farmId}/dashboard`);
  const activity = useQuery(`/farms/${farmId}/owner/activity`);

  const shortcuts = [
    ["tasks", "Worker tasks", ClipboardCheck],
    ["expenses", "Review expenses", Wallet],
    ["team", "Farm team", Users],
    ["assistant", "AI analysis", Brain],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Remote Owner Mode"
        subtitle="Stay connected to your farming enterprise from anywhere."
      />

      <section className="rounded-2xl bg-forest p-7 text-white space-y-3">
        <Globe2 size={42} className="text-green-200" />

        <h2 className="text-2xl font-bold">{farm.name}</h2>

        <p className="text-green-100">{farm.location}, {farm.country}</p>

        <p className="text-sm text-green-200">
          {connected ? "Real-time connection active" : "Live updates unavailable"}
        </p>
      </section>

      {/* Worker accountability and outstanding approvals */}
      <QueryView query={summary}>
        {(data) => (
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Total tasks" value={data.operations.totalTasks} />
            <Stat label="Verified tasks" value={data.operations.verifiedTasks} />
            <Stat label="Pending expenses" value={data.operations.pendingExpenses} />
          </div>
        )}
      </QueryView>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {shortcuts.map(([path, label, Icon]) => (
          <Link
            key={path}
            to={farmPath(farmId, path)}
            className="panel hover:border-growth"
          >
            <Icon size={30} className="text-growth" />
            <p className="mt-3 font-medium">{label}</p>
          </Link>
        ))}
      </section>

      {/* Recent farm activity feed */}
      <section className="panel space-y-4">
        <h2 className="section-title">Recent farm activity</h2>

        <QueryView query={activity}>
          {(records) => (
            <>
              {!records.length && <Empty message="No farm activity yet." />}

              {records.map((item) => (
                <article key={item.id} className="border-t py-3">
                  <p className="font-medium">{item.action}</p>
                  <p className="text-xs text-slate-500">
                    {dateTime(item.createdAt)}
                  </p>
                </article>
              ))}
            </>
          )}
        </QueryView>
      </section>
    </div>
  );
}