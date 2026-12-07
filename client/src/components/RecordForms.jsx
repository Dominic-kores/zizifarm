import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";
import { useAction } from "../hooks/useAction";

import Form from "./Form";
import { QueryView, Feedback, Empty, Status } from "./UI";

import {
  STAFF,
  productionTypes,
  healthTypes,
  movementTypes,
  units,
} from "../config/livestock";

import { readable, number, dateTime, kenyaToISO } from "../utils/format";

// ==========================================
// PRODUCTION RECORDS
// ==========================================

export function ProductionRecords({ base, target, grouped }) {
  const { request } = useApp();
  const { role } = useFarm();

  const query = useQuery(`${base}/production`);

  // Filter production types according to species and sex.
  const options = productionTypes[target.species]
    .filter((type) =>
      grouped ||
      target.sex === "FEMALE" ||
      !["MILK", "EGGS"].includes(type)
    )
    .map((type) => ({
      value: type,
      label: grouped && type === "WEIGHT"
        ? "Average weight (kg)"
        : {
            MILK: "Milk (litres)",
            EGGS: "Eggs (count)",
            FEED: "Feed (kg)",
            WEIGHT: "Weight (kg)",
            WOOL: "Wool (kg)",
          }[type],
    }));

  return (
    <section className="space-y-4">
      {STAFF.includes(role) && (
        <Form
          title="Record production"
          fields={[
            { name: "type", label: "Production type", options },
            {
              name: "quantity",
              label: "Quantity",
              type: "number",
              min: "0",
              max: "10000000",
              step: "0.001",
            },
            {
              name: "notes",
              label: "Notes",
              required: false,
              type: "textarea",
              maxLength: 500,
            },
          ]}
          disabled={target.currentCount === 0}
          onSubmit={(values) =>
            request(`${base}/production`, {
              method: "POST",
              body: {
                ...values,
                quantity: Number(values.quantity),
              },
            })
          }
        />
      )}

      <section className="panel space-y-3">
        <h2 className="section-title">Production history</h2>

        <QueryView query={query}>
          {(records) => (
            <>
              {!records.length && <Empty />}

              {records.map((record) => (
                <article key={record.id} className="border-t py-3">
                  <p className="font-semibold">
                    {readable(record.type)}: {number(record.quantity)}
                    {" "}{units[record.unit]}
                  </p>

                  <p className="text-sm">{record.notes}</p>

                  <p className="text-xs text-slate-500">
                    {dateTime(record.recordedAt)}
                  </p>
                </article>
              ))}
            </>
          )}
        </QueryView>
      </section>
    </section>
  );
}

// ==========================================
// HEALTH RECORDS AND VETERINARY VERIFICATION
// ==========================================

export function HealthRecords({ base, target, grouped }) {
  const { request } = useApp();
  const { role } = useFarm();

  const action = useAction();
  const query = useQuery(`${base}/health`);

  // Prepare optional quantities and Kenya-local follow-up dates.
  function saveHealth(values) {
    return request(`${base}/health`, {
      method: "POST",
      body: {
        type: values.type,
        description: values.description,
        ...(values.affectedCount
          ? { affectedCount: Number(values.affectedCount) }
          : {}),
        ...(values.dueAt
          ? { dueAt: kenyaToISO(values.dueAt) }
          : {}),
      },
    });
  }

  return (
    <section className="space-y-4">
      {[...STAFF, "VET"].includes(role) && (
        <Form
          title="Create health record"
          fields={[
            { name: "type", label: "Record type", options: healthTypes },
            {
              name: "description",
              label: "Observation or procedure",
              type: "textarea",
              maxLength: 2000,
            },
            ...(grouped
              ? [{
                  name: "affectedCount",
                  label: "Affected animals",
                  type: "number",
                  min: "1",
                  max: target.currentCount,
                  step: "1",
                  required: false,
                }]
              : []),
            {
              name: "dueAt",
              label: "Follow-up date — Kenya time",
              type: "datetime-local",
              required: false,
            },
          ]}
          initial={{ type: "OBSERVATION" }}
          onSubmit={saveHealth}
        />
      )}

      <section className="panel space-y-3">
        <h2 className="section-title">Health history</h2>

        <Feedback error={action.error} message={action.message} />

        <QueryView query={query}>
          {(records) => (
            <>
              {!records.length && <Empty />}

              {records.map((record) => (
                <article key={record.id} className="space-y-2 border-t py-3">
                  <div className="flex justify-between gap-2">
                    <p className="font-semibold">{readable(record.type)}</p>
                    <Status value={record.verifiedAt ? "VERIFIED" : "PENDING"} />
                  </div>

                  <p className="whitespace-pre-wrap text-sm">
                    {record.description}
                  </p>

                  {record.affectedCount != null && (
                    <p className="text-sm">
                      Affected animals: {record.affectedCount}
                    </p>
                  )}

                  <p className="text-xs text-slate-500">
                    Follow-up: {dateTime(record.dueAt)}
                  </p>

                  {role === "VET" && !record.verifiedAt && (
                    <button
                      className="btn"
                      disabled={action.busy}
                      onClick={() =>
                        action.run(() =>
                          request(`${base}/health/${record.id}/verify`, {
                            method: "PATCH",
                          })
                        )
                      }
                    >
                      Verify health record
                    </button>
                  )}
                </article>
              ))}
            </>
          )}
        </QueryView>
      </section>
    </section>
  );
}

// ==========================================
// GROUP POPULATION MOVEMENTS
// ==========================================

export function PopulationRecords({ base, target }) {
  const { request } = useApp();
  const { role } = useFarm();

  const query = useQuery(`${base}/movements`);

  const options = role === "WORKER"
    ? ["BIRTH", "DEATH"]
    : movementTypes;

  // Validate population changes before sending them to the backend.
  function saveMovement(values) {
    const count = Number(values.count);

    const decreasing = ["DEATH", "SALE", "TRANSFER_OUT"]
      .includes(values.type);

    if (decreasing && count > target.currentCount) {
      throw new Error("Movement exceeds current population");
    }

    if (!decreasing && target.currentCount + count > 1000000) {
      throw new Error("Population exceeds the permitted limit");
    }

    return request(`${base}/movements`, {
      method: "POST",
      body: { ...values, count },
    });
  }

  return (
    <section className="space-y-4">
      {STAFF.includes(role) && (
        <Form
          title="Record population movement"
          fields={[
            { name: "type", label: "Movement type", options },
            {
              name: "count",
              label: "Number of animals",
              type: "number",
              min: "1",
              max: "1000000",
              step: "1",
            },
            {
              name: "reason",
              label: "Reason",
              required: false,
              maxLength: 500,
            },
          ]}
          onSubmit={saveMovement}
        >
          <p className="text-sm text-slate-500">
            Current population: {number(target.currentCount)}
          </p>
        </Form>
      )}

      <section className="panel space-y-3">
        <h2 className="section-title">Population history</h2>

        <QueryView query={query}>
          {(records) => (
            <>
              {!records.length && <Empty />}

              {records.map((record) => (
                <article key={record.id} className="border-t py-3">
                  <p className="font-semibold">
                    {readable(record.type)} — {record.count}
                  </p>

                  <p className="text-sm">{record.reason}</p>

                  <p className="text-xs text-slate-500">
                    {dateTime(record.recordedAt)}
                  </p>
                </article>
              ))}
            </>
          )}
        </QueryView>
      </section>
    </section>
  );
}