import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";

import { io } from "socket.io-client";
import { api } from "../api";

const AppContext = createContext(null);

export function AppProvider({ children }) {
  // Global authentication, membership and connection state.
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [farms, setFarms] = useState([]);
  const [farmsLoading, setFarmsLoading] = useState(false);
  const [farmsError, setFarmsError] = useState("");
  const [connected, setConnected] = useState(false);
  const [version, setVersion] = useState(0);

  const sessionRef = useRef(null);

  // Trigger data refreshes after mutations or socket events.
  const refresh = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);

  // Clear private application state when authentication ends.
  const clearSession = useCallback(() => {
    sessionRef.current = null;

    setToken(null);
    setUser(null);
    setFarms([]);
    setFarmsLoading(false);
    setFarmsError("");
    setConnected(false);
  }, []);

  // Store the authenticated account and initialize farm loading.
  const login = useCallback((result) => {
    sessionRef.current = result.token;

    setUser(result.user);
    setToken(result.token);
    setFarms([]);
    setFarmsLoading(true);
    setFarmsError("");
  }, []);

  // Attach the current JWT to protected API requests.
  const request = useCallback(
    async (endpoint, options = {}) => {
      try {
        return await api(endpoint, { ...options, token });
      } catch (error) {
        if (
          token &&
          error.status === 401 &&
          sessionRef.current === token
        ) {
          clearSession();
        }

        throw error;
      }
    },
    [token, clearSession]
  );

  // Retrieve farm memberships when the session or data changes.
  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    setFarmsLoading(true);
    setFarmsError("");

    request("/farms", { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setFarms(result);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setFarmsError(error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setFarmsLoading(false);
        }
      });

    return () => controller.abort();
  }, [token, request, version]);

  // Establish an authenticated real-time Socket.IO connection.
  useEffect(() => {
    const socketUrl = import.meta.env.VITE_SOCKET_URL;

    if (!token || !socketUrl) return;

    const socket = io(socketUrl, {
      auth: { token },
    });

    function onConnect() {
      setConnected(true);
      refresh();
    }

    function onDisconnect() {
      setConnected(false);
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("farm:changed", refresh);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("farm:changed", refresh);
      socket.disconnect();

      setConnected(false);
    };
  }, [token, refresh]);

  // Refresh membership information periodically while signed in.
  useEffect(() => {
    if (!token) return;

    const timer = setInterval(refresh, 60000);

    return () => clearInterval(timer);
  }, [token, refresh]);

  // Revoke the backend session and clear local authentication.
  async function logout() {
    try {
      await request("/auth/logout", { method: "POST" });
    } finally {
      clearSession();
    }
  }

  return (
    <AppContext.Provider
      value={{
        token,
        user,
        farms,
        farmsLoading,
        farmsError,
        connected,
        version,
        login,
        logout,
        refresh,
        request,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

// Provide convenient access to global application state.
export function useApp() {
  const context = useContext(AppContext);

  if (!context) {
    throw new Error("useApp must be used inside AppProvider");
  }

  return context;
}