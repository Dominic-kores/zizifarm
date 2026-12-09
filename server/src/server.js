// Initialize monitoring before the application modules.
import "./config/monitoring.js";

import http from "node:http";

import { Server } from "socket.io";

import app from "./app.js";

import { db } from "./config/db.js";
import { env } from "./config/env.js";

import {
  getSession,
} from "./middleware/security.js";

// Create an HTTP server shared by Express and Socket.IO.
const server = http.createServer(app);

// ==========================================
// SOCKET.IO CONFIGURATION
// ==========================================

const io = new Server(server, {
  cors: {
    origin: env.CLIENT_URL || "https://zizifarm.vercel.app",

    methods: ["GET", "POST"],
  },
});

// Make Socket.IO accessible from Express route handlers.
app.set("io", io);

// ==========================================
// AUTHENTICATE SOCKET CONNECTIONS
// ==========================================

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth.token;

    // Reuse the same JWT and database session validation
    // used by our REST API.
    const session = await getSession(token);

    socket.data.userId = session.userId;

    socket.data.sessionId = session.id;

    socket.data.expiresAt = session.expiresAt;

    next();

  } catch {
    next(new Error("Unauthorized socket connection"));
  }
});

// ==========================================
// PRIVATE USER NOTIFICATION ROOMS
// ==========================================

io.on("connection", (socket) => {
  const {
    userId,
    sessionId,
    expiresAt,
  } = socket.data;

  // Only the backend assigns private room membership.
  // Clients cannot arbitrarily join another user's room.
  socket.join(`user:${userId}`);

  socket.join(`session:${sessionId}`);

  // Disconnect sockets when their JWT session expires.
  const remaining =
    new Date(expiresAt).getTime() - Date.now();

  const expiryTimer = setTimeout(() => {
    socket.disconnect(true);
  }, Math.max(0, remaining));

  socket.on("disconnect", () => {
    clearTimeout(expiryTimer);
  });
});

// ==========================================
// START APPLICATION
// ==========================================

async function startServer() {
  try {
    // Confirm database availability before accepting requests.
    await db.$connect();

    console.log("PostgreSQL connected");

    server.listen(
      env.PORT,

      "0.0.0.0",

      () => {
        console.log(
          `Zizifarm API running on port ${env.PORT}`
        );

        console.log(
          `Environment: ${env.NODE_ENV}`
        );

        console.log(
          `AI model: ${env.ANTHROPIC_MODEL}`
        );

        console.log(
          `Payments: M-Pesa ${env.MPESA_ENV}, ` +
          `Stripe ${env.STRIPE_MODE}`
        );
      }
    );

  } catch (error) {
    console.error(
      "Backend startup failed:",
      error.name
    );

    await db.$disconnect();

    process.exit(1);
  }
}

// ==========================================
// GRACEFUL SHUTDOWN
// ==========================================

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log(`Received ${signal}; closing server`);

  // Force termination if graceful shutdown hangs.
  const timeout = setTimeout(() => {
    process.exit(1);
  }, 10000);

  timeout.unref();

  // Close socket and HTTP connections.
  io.close(async () => {
    await db.$disconnect();

    clearTimeout(timeout);

    process.exit(0);
  });
}

process.on("SIGINT", () => {
  shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});

// Start the Express and Socket.IO server.
startServer();