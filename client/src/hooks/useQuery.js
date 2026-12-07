import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";

export function useQuery(endpoint) {
  const { request, version } = useApp();

  // Manage API response, loading and error states.
  const [state, setState] = useState({
    endpoint: null,
    data: null,
    loading: false,
    error: "",
  });

  // Fetch data whenever the endpoint or refresh version changes.
  useEffect(() => {
    if (!endpoint) return;

    const controller = new AbortController();

    setState((previous) => ({
      endpoint,
      data: previous.endpoint === endpoint
        ? previous.data
        : null,
      loading: true,
      error: "",
    }));

    request(endpoint, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({
            endpoint,
            data,
            loading: false,
            error: "",
          });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setState({
            endpoint,
            data: null,
            loading: false,
            error: error.message,
          });
        }
      });

    return () => controller.abort();
  }, [endpoint, request, version]);

  // Avoid displaying stale data from a different endpoint.
  if (!endpoint) {
    return { data: null, loading: false, error: "" };
  }

  if (state.endpoint !== endpoint) {
    return { data: null, loading: true, error: "" };
  }

  return state;
}