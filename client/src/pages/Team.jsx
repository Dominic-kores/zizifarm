import { useState } from "react";
import { Copy, UserPlus } from "lucide-react";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";
import { useAction } from "../hooks/useAction";

import Form from "../components/Form";

import {
  PageHeader,
  QueryView,
  Feedback,
  Empty,
  Status,
} from "../components/UI";

import { assignableRoles } from "../config/livestock";
import { dateTime, readable } from "../utils/format";

// Roles a demo account can have, with what each one shows off.
const DEMO_ROLES = [
  { value: "WORKER", label: "Worker", hint: "Records production and feed, completes tasks with photo evidence, requests expenses." },
  { value: "MANAGER", label: "Manager", hint: "Runs the farm day to day: assigns and verifies tasks, sees the dashboard and reports." },
  { value: "VET", label: "Vet", hint: "Adds and verifies health records for animals and groups." },
  { value: "VIEWER", label: "Viewer", hint: "Read-only access to livestock, production and feed records." },
];

export default function Team() {
  const { request } = useApp();
  const { farmId, role } = useFarm();

  const action = useAction();

  const [invitation, setInvitation] = useState("");
  const [smsSent, setSmsSent] = useState(false);
  // Logins created in this visit, newest first, one per role.
  const [demoMembers, setDemoMembers] = useState([]);
  const [demoRole, setDemoRole] = useState("WORKER");

  const base = `/farms/${farmId}`;
  const members = useQuery(`${base}/members`);

  // The server reports whether demo tools are turned on.
  const health = useQuery(role === "OWNER" ? "/health" : null);
  const demoTools = !!health.data?.demoTools;

  async function addDemoMember() {
    const result = await action.run(
      () => request(`${base}/demo-member`, {
        method: "POST",
        body: { role: demoRole },
      }),
      { success: `Demo ${readable(demoRole).toLowerCase()} ready` }
    );

    if (result.ok) {
      setDemoMembers((previous) => [
        result.data,
        ...previous.filter((item) => item.role !== result.data.role),
      ]);
    }
  }

  // Modify or revoke a member's farm-specific access.
  async function changeRole(member, newRole) {
    if (!window.confirm(`Change ${member.user.name}'s role?`)) return;

    await action.run(
      () => request(`${base}/members/${member.id}`, {
        method: "PATCH",
        body: { role: newRole },
      })
    );
  }

  async function revoke(member) {
    if (!window.confirm(`Revoke access for ${member.user.name}?`)) return;

    await action.run(
      () => request(`${base}/members/${member.id}`, {
        method: "DELETE",
      })
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Farm Team"
        subtitle="Manage farm workers and access permissions."
      />

      <Feedback error={action.error} message={action.message} />

      {/* Owner-only invitation form */}
      {role === "OWNER" && (
        <Form
          title="Invite a team member"
          fields={[
            { name: "phone", label: "Verified phone number", type: "tel" },
            { name: "role", label: "Farm role", options: assignableRoles },
          ]}
          initial={{ role: "WORKER" }}
          onSubmit={(values) => {
            setInvitation("");

            return request(`${base}/invitations`, {
              method: "POST",
              body: values,
            });
          }}
          onSuccess={(result) => {
            setInvitation(result.token);
            setSmsSent(!!result.smsSent);
          }}
          submitLabel="Create invitation"
        />
      )}

      {/* Owner-only demo members, shown when demo tools are on. */}
      {role === "OWNER" && demoTools && (
        <section className="panel space-y-4">
          <h2 className="section-title">Demo team member</h2>

          <p className="text-sm text-slate-600">
            Add a demo account with an email login to showcase what each
            role can see and do. No SMS needed. Demo workers also get two
            sample tasks. Adding the same role again creates a new password.
          </p>

          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-slate-700">Role</span>
              <select
                className="field"
                value={demoRole}
                onChange={(event) => setDemoRole(event.target.value)}
              >
                {DEMO_ROLES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              className="btn"
              disabled={action.busy}
              onClick={addDemoMember}
            >
              <UserPlus size={16} /> Add demo {readable(demoRole).toLowerCase()}
            </button>
          </div>

          <p className="text-xs text-slate-500">
            {DEMO_ROLES.find((item) => item.value === demoRole)?.hint}
          </p>

          {demoMembers.map((demo) => (
            <div
              key={demo.role}
              className="space-y-1 rounded-xl bg-green-50 p-4 text-sm text-green-900"
            >
              <p className="font-semibold">Demo {readable(demo.role)}</p>
              <p>
                Log in with <strong>email</strong> in a private
                window or on another device:
              </p>
              <p>Email: <code>{demo.email}</code></p>
              <p>Password: <code>{demo.password}</code></p>

              <button
                className="btn-secondary mt-2"
                onClick={() => action.run(
                  () => navigator.clipboard.writeText(
                    `Email: ${demo.email}\n` +
                    `Password: ${demo.password}`
                  ),
                  { success: "Login details copied", reload: false }
                )}
              >
                <Copy size={16} /> Copy login details
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Display the generated temporary invitation token. */}
      {invitation && (
        <section className="panel space-y-3">
          <h2 className="section-title">Invitation created</h2>

          <p className="text-sm">
            {smsSent
              ? "The token was sent by SMS to the invited phone. " +
                "You can also share it below if it doesn't arrive."
              : "The SMS could not be sent. Share this token " +
                "privately with the invited person."}
            {" "}It expires after 24 hours.
          </p>

          <textarea
            className="field"
            aria-label="Invitation token"
            value={invitation}
            readOnly
          />

          <button
            className="btn"
            disabled={action.busy}
            onClick={() => action.run(
              () => navigator.clipboard.writeText(invitation),
              { success: "Invitation copied", reload: false }
            )}
          >
            <Copy size={16} /> Copy invitation
          </button>
        </section>
      )}

      {/* Farm membership directory */}
      <section className="panel space-y-4">
        <h2 className="section-title">Registered members</h2>

        <QueryView query={members}>
          {(records) => (
            <>
              {!records.length && <Empty />}

              {records.map((member) => (
                <article key={member.id} className="flex flex-wrap
                  items-center justify-between gap-3 border-t py-4">

                  <div>
                    <p className="font-semibold">{member.user.name}</p>

                    <Status value={member.role} />

                    {member.expiresAt && (
                      <p className="mt-2 text-xs text-slate-500">
                        Access expiry: {dateTime(member.expiresAt)}
                      </p>
                    )}
                  </div>

                  {role === "OWNER" && member.role !== "OWNER" && (
                    <div className="flex flex-wrap gap-2">
                      <select
                        className="field w-auto"
                        aria-label={`Role for ${member.user.name}`}
                        value={member.role}
                        disabled={action.busy}
                        onChange={(e) => changeRole(member, e.target.value)}
                      >
                        {assignableRoles.map((item) => (
                          <option key={item} value={item}>
                            {readable(item)}
                          </option>
                        ))}
                      </select>

                      <button
                        className="btn-danger"
                        disabled={action.busy}
                        onClick={() => revoke(member)}
                      >
                        Revoke
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </>
          )}
        </QueryView>
      </section>
    </div>
  );
}