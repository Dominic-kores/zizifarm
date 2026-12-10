import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
} from "react-router-dom";

import { AppProvider, useApp } from "./context/AppContext";

import {
  RequireAuth,
  FarmScope,
  RequireRole,
  useFarm,
} from "./context/FarmContext";

import Workspace from "./layouts/Workspace";

import Landing from "./pages/Landing";
import Auth from "./pages/Auth";
import Farms from "./pages/Farms";
import Dashboard from "./pages/Dashboard";
import Livestock from "./pages/Livestock";
import LivestockDetail from "./pages/LivestockDetail";
import Team from "./pages/Team";
import Tasks from "./pages/Tasks";
import RemoteOwner from "./pages/RemoteOwner";
import Feeds from "./pages/Feeds";
import Expenses from "./pages/Expenses";
import Finance from "./pages/Finance";
import Payments from "./pages/Payments";
import Assistant from "./pages/Assistant";
import Reports from "./pages/Reports";
import Notifications from "./pages/Notifications";

import { LEADERS, STAFF, ALL_ROLES } from "./config/livestock";

// Default destination for the active farm role.
function FarmHome() {
  const { role } = useFarm();

  return (
    <Navigate
      replace
      to={LEADERS.includes(role) ? "dashboard" : "animals"}
    />
  );
}

// Handle Stripe's public return URL without exposing private records.
function CheckoutReturn() {
  const { user } = useApp();

  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <section className="panel max-w-md space-y-4">
        <h1 className="page-title">Checkout returned</h1>

        <p className="text-sm text-slate-600">
          Returning from Checkout does not establish payment success.
          The farm owner can verify the transaction through payment history.
        </p>

        <Link className="btn" to={user ? "/farms" : "/login"}>
          {user ? "Return to My Farms" : "Farmer login"}
        </Link>
      </section>
    </main>
  );
}

// Farm-specific feature routes and their authorized roles.
const farmRoutes = [
  ["dashboard", <Dashboard />, LEADERS],
  ["animals", <Livestock key="animals" />, ALL_ROLES],
  ["animals/:id", <LivestockDetail key="animal-profile" />, ALL_ROLES],
  ["groups", <Livestock key="groups" grouped />, ALL_ROLES],
  ["groups/:id", <LivestockDetail key="group-profile" grouped />, ALL_ROLES],
  ["team", <Team />, LEADERS],
  ["tasks", <Tasks />, STAFF],
  ["feeds", <Feeds />, [...STAFF, "VIEWER"]],
  ["owner", <RemoteOwner />, LEADERS],
  ["expenses", <Expenses />, STAFF],
  ["finance", <Finance />, LEADERS],
  ["payments", <Payments />, LEADERS],
  ["assistant", <Assistant />, STAFF],
  ["reports", <Reports />, LEADERS],
  ["notifications", <Notifications />, ALL_ROLES],
];

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Routes>

          {/* Public application routes */}
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Auth key="login" />} />
          <Route path="/register" element={<Auth key="register" register />} />
          <Route path="/payments" element={<CheckoutReturn />} />

          {/* Authenticated and farm-specific routes */}
          <Route element={<RequireAuth />}>
            <Route path="/farms" element={<Farms />} />

            <Route path="/farms/:farmId" element={<FarmScope />}>
              <Route element={<Workspace />}>
                <Route index element={<FarmHome />} />

                {farmRoutes.map(([path, component, roles]) => (
                  <Route
                    key={path}
                    path={path}
                    element={
                      <RequireRole roles={roles}>
                        {component}
                      </RequireRole>
                    }
                  />
                ))}

                <Route
                  path="*"
                  element={<Navigate to="/farms" replace />}
                />
              </Route>
            </Route>
          </Route>

          {/* Unknown application routes */}
          <Route path="*" element={<Navigate to="/" replace />} />

        </Routes>
      </AppProvider>
    </BrowserRouter>
  );
}