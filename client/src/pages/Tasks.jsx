import { useState } from "react";
import { Camera } from "lucide-react";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";
import { useAction } from "../hooks/useAction";

import Form from "../components/Form";

import {
  PageHeader,
  Field,
  Feedback,
  QueryView,
  Submit,
  Status,
  Empty,
} from "../components/UI";

import { LEADERS, STAFF } from "../config/livestock";
import { dateTime, kenyaToISO } from "../utils/format";

// ==========================================
// INDIVIDUAL TASK CARD
// ==========================================

function TaskCard({ task, base }) {
  const { user, request } = useApp();
  const { role } = useFarm();

  const action = useAction();

  const [photo, setPhoto] = useState(null);
  const [proofUrl, setProofUrl] = useState("");

  const assignedToMe = task.assignedTo === user.id;

  const canReview =
    LEADERS.includes(role) &&
    !assignedToMe &&
    task.status === "SUBMITTED";

  // Validate and upload photographic evidence as multipart FormData.
  async function uploadProof(event) {
    event.preventDefault();

    if (
      !photo ||
      !["image/jpeg", "image/png"].includes(photo.type) ||
      photo.size > 5 * 1024 * 1024
    ) {
      action.setError("Select a JPEG or PNG image smaller than 5 MB");
      return;
    }

    const formData = new FormData();
    formData.append("photo", photo);

    const result = await action.run(
      () => request(`${base}/tasks/${task.id}/proof`, {
        method: "POST",
        body: formData,
      }),
      { success: "Evidence submitted" }
    );

    if (result.ok) {
      setPhoto(null);
      setProofUrl("");
    }
  }

  // Retrieve an authorized temporary Cloudinary download link.
  async function viewProof() {
    const result = await action.run(
      () => request(`${base}/tasks/${task.id}/proof`),
      { reload: false, success: "Evidence link retrieved" }
    );

    if (result.ok) setProofUrl(result.data.url);
  }

  return (
    <article className="panel space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="section-title">{task.title}</h3>

          <p className="text-sm text-slate-500">
            Assigned to: {task.assignee?.name}
          </p>
        </div>

        <Status value={task.status} />
      </div>

      <p className="text-sm">{task.description}</p>

      <p className="text-xs text-slate-500">
        Deadline: {dateTime(task.dueAt)}
      </p>

      {task.reviewNote && (
        <p className="rounded-xl bg-slate-50 p-3 text-sm">
          Review: {task.reviewNote}
        </p>
      )}

      <Feedback error={action.error} message={action.message} />

      {/* Evidence submission is restricted to the assigned worker. */}
      {assignedToMe && ["PENDING", "REJECTED"].includes(task.status) && (
        <form onSubmit={uploadProof} className="space-y-3">
          <Field label="Photographic evidence">
            <input
              type="file"
              className="field"
              accept="image/jpeg,image/png"
              disabled={action.busy}
              required
              onChange={(e) => setPhoto(e.target.files?.[0] || null)}
            />
          </Field>

          <Submit busy={action.busy}>
            <Camera size={18} /> Submit evidence
          </Submit>
        </form>
      )}

      {task.proofKey && (
        <button
          className="btn-secondary"
          onClick={viewProof}
          disabled={action.busy}
        >
          Retrieve evidence
        </button>
      )}

      {proofUrl.startsWith("https://") && (
        <a
          href={proofUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-sm font-medium text-growth"
        >
          Open private photograph
        </a>
      )}

      {/* Owners and managers review other users' submitted work. */}
      {canReview && (
        <Form
          title="Review evidence"
          fields={[
            {
              name: "status",
              label: "Decision",
              options: ["VERIFIED", "REJECTED"],
            },
            {
              name: "reviewNote",
              label: "Review comments",
              type: "textarea",
              required: false,
              maxLength: 500,
            },
          ]}
          onSubmit={(values) =>
            request(`${base}/tasks/${task.id}/review`, {
              method: "PATCH",
              body: values,
            })
          }
          submitLabel="Save review"
        />
      )}
    </article>
  );
}

// ==========================================
// TASK MANAGEMENT PAGE
// ==========================================

export default function Tasks() {
  const { request } = useApp();
  const { farmId, role } = useFarm();

  const base = `/farms/${farmId}/owner`;
  const tasks = useQuery(`${base}/tasks`);

  const canAssign = LEADERS.includes(role);

  const members = useQuery(
    canAssign ? `/farms/${farmId}/members` : null
  );

  // Include only active members eligible for task assignment.
  const eligible = (members.data || [])
    .filter((member) =>
      STAFF.includes(member.role) &&
      !member.revokedAt &&
      (!member.expiresAt || new Date(member.expiresAt) > new Date())
    )
    .map((member) => ({
      value: member.userId,
      label: `${member.user.name} — ${member.role}`,
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Worker Tasks"
        subtitle="Assign tasks and verify worker activities."
      />

      {canAssign && (
        <>
          <Feedback error={members.error} />

          <Form
            title="Assign a new task"
            fields={[
              { name: "title", label: "Task title", maxLength: 500 },
              { name: "assignedTo", label: "Assigned worker", options: eligible },
              {
                name: "description",
                label: "Description",
                type: "textarea",
                required: false,
                maxLength: 500,
              },
              {
                name: "dueAt",
                label: "Deadline — Kenya time",
                type: "datetime-local",
              },
            ]}
            disabled={!eligible.length}
            onSubmit={(values) =>
              request(`${base}/tasks`, {
                method: "POST",
                body: {
                  ...values,
                  dueAt: kenyaToISO(values.dueAt),
                },
              })
            }
            submitLabel="Assign task"
          />
        </>
      )}

      <QueryView query={tasks}>
        {(records) => (
          <>
            {!records.length && <Empty message="No tasks assigned." />}

            <section className="grid items-start gap-4 xl:grid-cols-2">
              {records.map((task) => (
                <TaskCard
                  key={`${task.id}:${task.proofKey || ""}`}
                  task={task}
                  base={base}
                />
              ))}
            </section>
          </>
        )}
      </QueryView>
    </div>
  );
}