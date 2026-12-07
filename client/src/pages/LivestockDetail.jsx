import { useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";
import { useAction } from "../hooks/useAction";

import Form from "../components/Form";

import {
  ProductionRecords,
  HealthRecords,
  PopulationRecords,
} from "../components/RecordForms";

import { PageHeader, QueryView, Feedback, Stat } from "../components/UI";
import { purposes, breeds, LEADERS } from "../config/livestock";
import { readable, number, farmPath } from "../utils/format";

// Reset profile state whenever a different animal or group is opened.
export default function LivestockDetail({ grouped = false }) {
  const { id } = useParams();

  return <Profile key={`${grouped}-${id}`} id={id} grouped={grouped} />;
}

function Profile({ id, grouped }) {
  const { request } = useApp();
  const { farmId, role } = useFarm();

  const navigate = useNavigate();
  const action = useAction();

  const [editing, setEditing] = useState(false);

  const resource = grouped ? "groups" : "animals";
  const base = `/farms/${farmId}/${resource}/${id}`;
  const query = useQuery(base);

  // Archive livestock while preserving its historical database records.
  async function archive() {
    if (!window.confirm("Archive this livestock record?")) return;

    const result = await action.run(
      () => request(base, { method: "DELETE" })
    );

    if (result.ok) navigate(farmPath(farmId, resource));
  }

  return (
    <div className="space-y-6">
      <Link to={farmPath(farmId, resource)} className="text-sm text-growth">
        ← Back to livestock
      </Link>

      <Feedback error={action.error} />

      <QueryView query={query}>
        {(target) => (
          <>
            <PageHeader
              title={target.name}
              subtitle={`${readable(target.species)} · ${target.breed}`}
            >
              <div className="flex gap-2">
                {LEADERS.includes(role) && (
                  <button
                    className="btn-secondary"
                    onClick={() => setEditing(!editing)}
                  >
                    {editing ? "Cancel" : "Edit profile"}
                  </button>
                )}

                {role === "OWNER" && (
                  <button
                    className="btn-danger"
                    onClick={archive}
                    disabled={action.busy}
                  >
                    Archive
                  </button>
                )}
              </div>
            </PageHeader>

            {/* Livestock profile information */}
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat
                label={grouped ? "Group code" : "Animal tag"}
                value={grouped ? target.code : target.tag}
              />

              <Stat label="Purpose" value={readable(target.purpose)} />

              <Stat
                label={grouped ? "Current population" : "Sex"}
                value={grouped
                  ? number(target.currentCount)
                  : readable(target.sex)}
              />
            </div>

            {/* Update permitted profile fields */}
            {editing && LEADERS.includes(role) && (
              <Form
                title="Edit profile"
                fields={[
                  { name: "name", label: "Name", maxLength: 100 },
                  {
                    name: grouped ? "code" : "tag",
                    label: grouped ? "Group code" : "Animal tag",
                    maxLength: 100,
                  },
                  {
                    name: "breed",
                    label: "Breed",
                    suggestions: breeds[target.species],
                  },
                  {
                    name: "purpose",
                    label: "Farming purpose",
                    options: purposes[target.species],
                  },
                  ...(!grouped
                    ? [{
                        name: "sex",
                        label: "Sex",
                        options: ["MALE", "FEMALE", "UNKNOWN"],
                      }]
                    : []),
                ]}
                initial={target}
                onSubmit={(values) =>
                  request(base, {
                    method: "PATCH",
                    body: values,
                  })
                }
                onSuccess={() => setEditing(false)}
              />
            )}

            {/* Render records according to role and livestock type. */}
            <div className="grid items-start gap-5 xl:grid-cols-2">
              {role !== "VET" && (
                <ProductionRecords
                  base={base}
                  target={target}
                  grouped={grouped}
                />
              )}

              <HealthRecords
                base={base}
                target={target}
                grouped={grouped}
              />

              {grouped && (
                <PopulationRecords base={base} target={target} />
              )}
            </div>
          </>
        )}
      </QueryView>
    </div>
  );
}