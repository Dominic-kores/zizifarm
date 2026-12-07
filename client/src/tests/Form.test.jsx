import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
} from "vitest";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import Form from "../components/Form";

// Mock global refresh while testing the actual form component.
const { refresh } = vi.hoisted(() => ({
  refresh: vi.fn(),
}));

vi.mock("../context/AppContext", () => ({
  useApp: () => ({ refresh }),
}));

const fields = [
  { name: "description", label: "Description" },
  { name: "amount", label: "Amount", inputMode: "decimal" },
];

describe("Reusable form", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders the configured fields", () => {
    render(<Form fields={fields} onSubmit={vi.fn()} />);

    expect(screen.getByLabelText("Description")).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toBeInTheDocument();
  });

  it("submits financial amounts as decimal strings", async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue({ id: "expense-1" });

    render(<Form fields={fields} onSubmit={submit} />);

    await user.type(screen.getByLabelText("Description"), "Animal feed");
    await user.type(screen.getByLabelText("Amount"), "2500.50");
    await user.click(screen.getByRole("button", { name: "Save record" }));

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith({
        description: "Animal feed",
        amount: "2500.50",
      });

      expect(refresh).toHaveBeenCalled();
    });
  });

  it("displays API validation errors", async () => {
    const user = userEvent.setup();

    const submit = vi.fn().mockRejectedValue(
      new Error("Insufficient permissions")
    );

    render(
      <Form
        fields={fields}
        initial={{ description: "Animal feed", amount: "500" }}
        onSubmit={submit}
      />
    );

    await user.click(screen.getByRole("button", { name: "Save record" }));

    expect(await screen.findByRole("alert"))
      .toHaveTextContent("Insufficient permissions");

    expect(refresh).not.toHaveBeenCalled();
  });

  it("resets the form after successful submission", async () => {
    const user = userEvent.setup();

    render(
      <Form fields={fields} onSubmit={vi.fn().mockResolvedValue({})} />
    );

    await user.type(screen.getByLabelText("Description"), "Animal feed");
    await user.type(screen.getByLabelText("Amount"), "500");
    await user.click(screen.getByRole("button", { name: "Save record" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Description")).toHaveValue("");
    });
  });

  it("disables unavailable forms", () => {
    render(<Form fields={fields} onSubmit={vi.fn()} disabled />);

    expect(screen.getByRole("button")).toBeDisabled();
  });
});