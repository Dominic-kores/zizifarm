import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, MapPin, ArrowRight } from "lucide-react";
import { Logo } from "../components/Logo";

import { useApp } from "../context/AppContext";
import { useAction } from "../hooks/useAction";

import Form from "../components/Form";

import {
  PageHeader,
  Loading,
  Feedback,
  Empty,
  Status,
} from "../components/UI";

import { speciesOptions, LEADERS } from "../config/livestock";
import { farmPath } from "../utils/format";

// Shared farm creation and editing form.
function FarmForm({ farm, onClose }) {
  const { request } = useApp();

  const [categories, setCategories] = useState(
    farm?.categories || []
  );

  function toggleCategory(value) {
    setCategories((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value]
    );
  }

  // Create a new farm or update an existing farm.
  function save(values) {
    if (!categories.length) {
      throw new Error("Select at least one farming category");
    }

    return request(farm ? `/farms/${farm.id}` : "/farms", {
      method: farm ? "PATCH" : "POST",
      body: { ...values, categories },
    });
  }

  return (
    <Form
      title={farm ? "Edit farm profile" : "Create a farm"}
      fields={[
        { name: "name", label: "Farm name", maxLength: 200 },
        { name: "location", label: "Location", maxLength: 200 },
        { name: "county", label: "County", required: false },
      ]}
      initial={farm || {}}
      onSubmit={save}
      onSuccess={onClose}
      submitLabel={farm ? "Save changes" : "Create farm"}
    >
      {/* Select one or more livestock enterprises. */}
      <div className="space-y-3 md:col-span-2">
        <p className="text-sm font-medium">Farming enterprises</p>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {speciesOptions.map((item) => (
            <button
              type="button"
              key={item.value}
              aria-pressed={categories.includes(item.value)}
              onClick={() => toggleCategory(item.value)}
              className={`rounded-xl border p-4
                ${categories.includes(item.value)
                  ? "border-growth bg-sage"
                  : "border-slate-200"}`}
            >
              <span className="block text-3xl">{item.icon}</span>
              <span className="text-sm">{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </Form>
  );
}

export default function Farms() {
  const {
    user,
    farms,
    farmsLoading,
    farmsError,
    request,
    refresh,
    logout,
  } = useApp();

  const action = useAction();

  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="min-h-screen bg-canvas">

      {/* Account navigation */}
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-7xl items-center
          justify-between px-5 py-4">

          <Link to="/" className="flex items-center gap-2
            text-2xl font-bold text-forest">
            <Logo size={44} /> zizifarm.
          </Link>

          <button
            className="btn-secondary"
            disabled={action.busy}
            onClick={() => action.run(logout, { reload: false })}
          >
            Log out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-5 py-8">
        <PageHeader
          title="My Farms"
          subtitle={`Welcome, ${user.name}. Manage your farming enterprises.`}
        >
          <button
            className="btn"
            onClick={() => {
              setEditing(null);
              setShowForm(true);
            }}
          >
            <Plus size={18} /> Create farm
          </button>
        </PageHeader>

        <Feedback error={farmsError || action.error} />

        {farmsError && (
          <button className="btn-secondary" onClick={refresh}>Retry</button>
        )}

        {farmsLoading && !farms.length && <Loading />}

        {!farmsLoading && !farmsError && !farms.length && (
          <Empty message="You have not registered a farm yet." />
        )}

        {/* Render the authenticated user's independent farm workspaces. */}
        {!farmsError && (
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {farms.map((item) => (
              <article key={item.farmId} className="panel space-y-4">
                <div className="flex justify-between">
                  <Logo size={44} />
                  <Status value={item.role} />
                </div>

                <h2 className="section-title">{item.farm.name}</h2>

                <p className="flex items-center gap-2 text-sm text-slate-500">
                  <MapPin size={16} />
                  {item.farm.location}, {item.farm.country}
                </p>

                <div className="flex flex-wrap gap-2">
                  {item.farm.categories.map((category) => (
                    <span
                      key={category}
                      className="rounded-lg bg-sage px-2 py-1 text-xs"
                    >
                      {speciesOptions.find(
                        (species) => species.value === category
                      )?.label}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    className="btn"
                    to={farmPath(
                      item.farmId,
                      LEADERS.includes(item.role) ? "dashboard" : "animals"
                    )}
                  >
                    Open farm <ArrowRight size={16} />
                  </Link>

                  {item.role === "OWNER" && (
                    <button
                      className="btn-secondary"
                      onClick={() => {
                        setEditing(item.farm);
                        setShowForm(true);
                      }}
                    >
                      Edit profile
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}

        {/* Farm creation and invitation acceptance */}
        <section className="grid items-start gap-5 lg:grid-cols-2">
          {showForm && (
            <div className="space-y-3">
              <FarmForm
                key={editing?.id || "new"}
                farm={editing}
                onClose={() => setShowForm(false)}
              />

              <button
                className="btn-secondary"
                onClick={() => setShowForm(false)}
              >
                Close
              </button>
            </div>
          )}

          <Form
            title="Join an existing farm"
            fields={[
              {
                name: "token",
                label: "Invitation token",
                type: "textarea",
                minLength: 64,
                maxLength: 64,
              },
            ]}
            onSubmit={(values) =>
              request("/farms/accept-invitation", {
                method: "POST",
                body: values,
              })
            }
            submitLabel="Accept invitation"
          >
            <p className="text-sm text-slate-500 md:col-span-2">
              A verified phone account and a farm invitation are required.
            </p>
          </Form>
        </section>
      </main>
    </div>
  );
}