import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { MemoryRouter, Routes, Route } from "react-router-dom";

import {
  RequireAuth,
  FarmScope,
  RequireRole,
} from "../context/FarmContext";

import { useApp } from "../context/AppContext";

vi.mock("../context/AppContext", () => ({
  useApp: vi.fn(),
}));

// Prepare an authenticated test account with a specific farm role.
function renderFarm(role) {
  useApp.mockReturnValue({
    user: { id: "user-1" },
    farms: role
      ? [{
          farmId: "farm-1",
          role,
          farm: { id: "farm-1", name: "Test Farm" },
        }]
      : [],
    farmsLoading: false,
    farmsError: "",
  });

  return render(
    <MemoryRouter initialEntries={["/farms/farm-1/finance"]}>
      <Routes>
        <Route path="/farms/:farmId" element={<FarmScope />}>
          <Route
            path="finance"
            element={
              <RequireRole roles={["OWNER", "MANAGER"]}>
                <p>Private financial dashboard</p>
              </RequireRole>
            }
          />
        </Route>

        <Route path="/farms" element={<p>My Farms page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("Farm route authorization", () => {
  it("allows authorized farm owners", () => {
    renderFarm("OWNER");

    expect(screen.getByText("Private financial dashboard"))
      .toBeInTheDocument();
  });

  it("blocks workers from financial pages", () => {
    renderFarm("WORKER");

    expect(screen.getByRole("alert")).toBeInTheDocument();

    expect(screen.queryByText("Private financial dashboard"))
      .not.toBeInTheDocument();
  });

  it("redirects users without farm membership", () => {
    renderFarm(null);

    expect(screen.getByText("My Farms page")).toBeInTheDocument();
  });

  it("redirects unauthenticated users to login", () => {
    useApp.mockReturnValue({ user: null });

    render(
      <MemoryRouter initialEntries={["/private"]}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/private" element={<p>Protected page</p>} />
          </Route>

          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Login page")).toBeInTheDocument();
  });
});