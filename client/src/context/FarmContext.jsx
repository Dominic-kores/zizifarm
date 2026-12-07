import { createContext, useContext } from "react";
import { Navigate, Outlet, useParams } from "react-router-dom";

import { useApp } from "./AppContext";
import { Loading, Feedback } from "../components/UI";

const FarmContext = createContext(null);

// Restrict private routes to authenticated accounts.
export function RequireAuth() {
  const { user } = useApp();

  return user
    ? <Outlet />
    : <Navigate to="/login" replace />;
}

// Verify access to the selected farm workspace.
export function FarmScope() {
  const { farmId } = useParams();

  const {
    farms,
    farmsLoading,
    farmsError,
    refresh,
  } = useApp();

  const membership = farms.find(
    (item) =>
      item.farmId === farmId &&
      !item.revokedAt &&
      (
        !item.expiresAt ||
        new Date(item.expiresAt) > new Date()
      )
  );

  if (farmsError) {
    return (
      <div className="space-y-3 p-6">
        <Feedback error={farmsError} />

        <button className="btn" onClick={refresh}>
          Retry
        </button>
      </div>
    );
  }

  if (!membership && farmsLoading) {
    return <Loading />;
  }

  if (!membership) {
    return <Navigate to="/farms" replace />;
  }

  // Remount the workspace when the farm or user's role changes.
  return (
    <FarmContext.Provider
      key={`${farmId}:${membership.role}`}
      value={{
        farmId,
        farm: membership.farm,
        role: membership.role,
        membership,
      }}
    >
      <Outlet />
    </FarmContext.Provider>
  );
}

// Expose the active farm and its permissions.
export function useFarm() {
  const context = useContext(FarmContext);

  if (!context) {
    throw new Error("useFarm must be used inside FarmScope");
  }

  return context;
}

// Restrict individual pages according to farm-specific roles.
export function RequireRole({ roles, children }) {
  const { role } = useFarm();

  if (!roles.includes(role)) {
    return <Feedback error="You cannot access this page." />;
  }

  return children;
}