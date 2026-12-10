import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";

import {
  LayoutDashboard,
  PawPrint,
  Layers,
  Users,
  ClipboardList,
  Globe2,
  Wallet,
  Receipt,
  CreditCard,
  Brain,
  FileText,
  Bell,
  Menu,
  X,
  LogOut,
  Tractor,
  Wheat,
} from "lucide-react";
import { Logo } from "../components/Logo";

import { useApp } from "../context/AppContext";
import { useFarm } from "../context/FarmContext";
import { useQuery } from "../hooks/useQuery";

import { ALL_ROLES, LEADERS, STAFF } from "../config/livestock";
import { farmPath } from "../utils/format";

// Navigation configuration with farm-specific role permissions.
const navigation = [
  ["dashboard", "Overview", LayoutDashboard, LEADERS],
  ["animals", "Individual Animals", PawPrint, ALL_ROLES],
  ["groups", "Groups & Batches", Layers, ALL_ROLES],
  ["team", "Farm Team", Users, LEADERS],
  ["tasks", "Worker Tasks", ClipboardList, STAFF],
  ["feeds", "Feeds", Wheat, [...STAFF, "VIEWER"]],
  ["owner", "Remote Owner", Globe2, LEADERS],
  ["expenses", "Expenses", Receipt, STAFF],
  ["finance", "Finance", Wallet, LEADERS],
  ["payments", "Payments", CreditCard, LEADERS],
  ["assistant", "Zizi Assistant", Brain, STAFF],
  ["reports", "PDF Reports", FileText, LEADERS],
  ["notifications", "Notifications", Bell, ALL_ROLES],
];

export default function Workspace() {
  const { user, farms, connected, logout } = useApp();
  const { farmId, role } = useFarm();

  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const notifications = useQuery(
    `/farms/${farmId}/owner/notifications`
  );

  const unread = (notifications.data || [])
    .filter((item) => !item.readAt).length;

  // Switch workspaces using the selected farm's role.
  function switchFarm(id) {
    const selected = farms.find((item) => item.farmId === id);

    if (!selected) return;

    navigate(farmPath(
      id,
      LEADERS.includes(selected.role) ? "dashboard" : "animals"
    ));
  }

  async function signOut() {
    try {
      await logout();
    } finally {
      navigate("/login", { replace: true });
    }
  }

  return (
    <div className="min-h-screen bg-canvas">

      {/* Mobile navigation overlay */}
      {menuOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* Responsive sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64
        flex-col bg-forest text-white transition-transform
        lg:translate-x-0
        ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}>

        <div className="flex items-center justify-between
          border-b border-white/10 p-5">

          <Link to="/farms" className="flex items-center gap-2
            text-2xl font-bold">
            <Logo size={44} /> zizifarm.
          </Link>

          <button
            className="lg:hidden"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          >
            <X />
          </button>
        </div>

        <p className="px-5 pt-5 text-xs uppercase text-green-200">
          Farm management
        </p>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          <Link to="/farms" className="flex items-center gap-3
            rounded-xl p-3 text-sm hover:bg-white/10">
            <Tractor size={19} /> My Farms
          </Link>

          {/* Render only navigation items permitted for this role. */}
          {navigation
            .filter(([, , , roles]) => roles.includes(role))
            .map(([path, label, Icon]) => (
              <NavLink
                key={path}
                to={farmPath(farmId, path)}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl p-3 text-sm
                  ${isActive
                    ? "bg-white/15 font-semibold"
                    : "text-green-100 hover:bg-white/10"}`
                }
              >
                <Icon size={19} /> {label}
              </NavLink>
            ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <p className="font-semibold">{user.name}</p>
          <p className="text-xs text-green-200">{role}</p>

          <button
            onClick={signOut}
            className="mt-4 flex w-full items-center gap-2
              rounded-xl bg-white/10 p-3 text-sm"
          >
            <LogOut size={17} /> Log out
          </button>
        </div>
      </aside>

      {/* Workspace header and selected feature page */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center
          gap-3 border-b bg-white px-4 py-4">

          <button
            className="lg:hidden"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(true)}
          >
            <Menu />
          </button>

          <div className="min-w-0 flex-1">
            <select
              className="field max-w-sm"
              aria-label="Select farm"
              value={farmId}
              onChange={(e) => switchFarm(e.target.value)}
            >
              {farms.map((item) => (
                <option key={item.farmId} value={item.farmId}>
                  {item.farm.name}
                </option>
              ))}
            </select>
          </div>

          <span className="hidden items-center gap-2
            text-xs text-slate-500 sm:flex">
            <span className={`h-2 w-2 rounded-full
              ${connected ? "bg-green-500" : "bg-slate-400"}`} />

            {connected ? "Live updates" : "Disconnected"}
          </span>

          <Link
            to={farmPath(farmId, "notifications")}
            aria-label={`${unread} recent unread notifications`}
            className="relative rounded-full p-2 hover:bg-slate-100"
          >
            <Bell size={23} />

            {unread > 0 && (
              <span className="absolute -top-1 -right-1 rounded-full
                bg-red-600 px-1.5 text-xs text-white">
                {unread}
              </span>
            )}
          </Link>
        </header>

        <main className="mx-auto max-w-7xl p-4 md:p-7">
          <Outlet />
        </main>
      </div>
    </div>
  );
}