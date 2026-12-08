import { Bell, CheckCheck, RefreshCw } from "lucide-react";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";
import { useAction } from "../hooks/useAction";

import { PageHeader, QueryView, Feedback, Empty } from "../components/UI";
import { dateTime } from "../utils/format";

export default function Notifications() {
  const { request, connected, refresh } = useApp();
  const { farmId } = useFarm();

  const action = useAction();

  const base = `/farms/${farmId}/owner/notifications`;
  const query = useQuery(base);

  // Count unread notifications within the returned recent records.
  const unread = (query.data || [])
    .filter((item) => !item.readAt).length;

  async function markRead(id) {
    await action.run(
      () => request(`${base}/${id}/read`, { method: "PATCH" }),
      { success: "Notification marked as read" }
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        subtitle="Stay informed about farm activities."
      >
        <button
          className="btn-secondary"
          onClick={refresh}
          disabled={query.loading}
        >
          <RefreshCw
            size={17}
            className={query.loading ? "animate-spin" : ""}
          />
          {query.loading ? "Refreshing…" : "Refresh"}
        </button>
      </PageHeader>

      <section className="panel flex flex-wrap items-center
        justify-between gap-3">

        <div className="flex items-center gap-3">
          <Bell size={28} className="text-growth" />
          <p className="font-semibold">{unread} recent unread notifications</p>
        </div>

        <p className="text-sm text-slate-500">
          {connected ? "Live updates connected" : "Live connection unavailable"}
        </p>
      </section>

      <Feedback error={action.error} message={action.message} />

      {/* Display persistent notifications and read controls. */}
      <QueryView query={query}>
        {(records) => (
          <>
            {!records.length && <Empty message="No notifications yet." />}

            <section className="space-y-3">
              {records.map((item) => (
                <article
                  key={item.id}
                  className={`panel flex flex-wrap items-center
                    justify-between gap-4
                    ${!item.readAt ? "border-green-300 bg-green-50" : ""}`}
                >
                  <div>
                    <p className="font-medium">{item.message}</p>

                    <p className="mt-1 text-xs text-slate-500">
                      {dateTime(item.createdAt)}
                    </p>
                  </div>

                  {!item.readAt ? (
                    <button
                      className="btn-secondary"
                      disabled={action.busy}
                      onClick={() => markRead(item.id)}
                    >
                      <CheckCheck size={17} /> Mark as read
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500">Read</span>
                  )}
                </article>
              ))}
            </section>
          </>
        )}
      </QueryView>

      <p className="text-xs text-slate-500">
        Showing up to the 50 most recent notifications.
      </p>
    </div>
  );
}