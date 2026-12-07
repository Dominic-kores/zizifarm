import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App.jsx";
import "./index.css";

// Mount the React application and enable development checks.
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);