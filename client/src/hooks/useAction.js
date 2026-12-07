import { useRef, useState } from "react";
import { useApp } from "../context/AppContext";

export function useAction() {
  const { refresh } = useApp();

  // Manage write operations and prevent repeated submissions.
  const running = useRef(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function run(
    operation,
    {
      success = "Operation completed",
      reload = true,
    } = {}
  ) {
    if (running.current) return { ok: false };

    running.current = true;

    setBusy(true);
    setError("");
    setMessage("");

    // Execute the operation and refresh subscribed components.
    try {
      const data = await operation();

      setMessage(success);

      if (reload) refresh();

      return { ok: true, data };
    } catch (error) {
      setError(error.message);

      return { ok: false };
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return {
    run,
    busy,
    error,
    message,
    setError,
  };
}