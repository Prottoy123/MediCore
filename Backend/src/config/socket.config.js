import { Server } from "socket.io";
import { verifyAccessToken } from "../utils/token.js";

let io = null;

/**
 * Extracts a single cookie value by name from the raw Cookie header.
 *
 * @param {string | undefined} cookieHeader
 * @param {string} name
 * @returns {string | null}
 */
const parseCookieValue = (cookieHeader, name) => {
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const [rawKey, ...rawValueParts] = pair.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rawValueParts.join("="));
    }
  }
  return null;
};

/**
 * Resolves allowed CORS origins from CORS_ORIGIN env variable.
 *
 * @returns {string | string[]}
 */
const getAllowedOrigins = () => {
  const raw = process.env.CORS_ORIGIN || "http://localhost:5173";
  const origins = raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return origins.length === 1 ? origins[0] : origins;
};

/**
 * Builds the canonical queue room name matching appointment.service.js:
 * `queue:${branchId}:${doctorId}:${date}` (YYYY-MM-DD).
 *
 * @param {{ branchId?: string, doctorId?: string, date?: string }} payload
 * @returns {string | null}
 */
const buildQueueRoomName = (payload) => {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const branchId = payload.branchId ? String(payload.branchId).trim() : "";
  const doctorId = payload.doctorId ? String(payload.doctorId).trim() : "";
  const rawDate = payload.date ? String(payload.date).trim() : "";

  if (!branchId || !doctorId || !rawDate) {
    return null;
  }

  // Normalize ISO date strings to YYYY-MM-DD if provided
  const dateMatch = rawDate.match(/^(\d{4}-\d{2}-\d{2})/);
  const formattedDate = dateMatch ? dateMatch[1] : rawDate;

  return `queue:${branchId}:${doctorId}:${formattedDate}`;
};

/**
 * Initializes Socket.io on the HTTP server with CORS and JWT handshake authentication.
 *
 * @param {import("http").Server} httpServer - Node HTTP server instance.
 * @returns {Server} Initialized Socket.io server instance.
 */
const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: getAllowedOrigins(),
      credentials: true,
      methods: ["GET", "POST"],
    },
  });

  // Authenticate each socket connection using a JWT from handshake auth, headers, or cookies
  io.use((socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token;
      const authHeader = socket.handshake.headers?.authorization;
      const cookieToken = parseCookieValue(
        socket.handshake.headers?.cookie,
        "accessToken"
      );

      let token = authToken || cookieToken;
      if (!token && authHeader?.startsWith("Bearer ")) {
        token = authHeader.slice(7).trim();
      }
      if (typeof token === "string" && token.startsWith("Bearer ")) {
        token = token.slice(7).trim();
      }

      if (!token) {
        return next(new Error("Authentication error: missing token"));
      }

      const decoded = verifyAccessToken(token);
      socket.user = decoded;
      return next();
    } catch (_error) {
      return next(new Error("Authentication error: invalid token"));
    }
  });

  io.on("connection", (socket) => {
    // Join user and branch rooms for targeted live queue and notification events
    if (socket.user?.id) {
      socket.join(`user:${socket.user.id}`);
    }
    if (socket.user?.branchId) {
      socket.join(`branch:${socket.user.branchId}`);
    }

    // Subscribe client to a specific doctor-branch-date live queue room
    socket.on("join_queue_room", (payload) => {
      const roomName = buildQueueRoomName(payload);
      if (roomName) {
        socket.join(roomName);
      }
    });

    // Unsubscribe client when leaving the queue view to prevent unnecessary broadcasts
    socket.on("leave_queue_room", (payload) => {
      const roomName = buildQueueRoomName(payload);
      if (roomName) {
        socket.leave(roomName);
      }
    });

    if (process.env.NODE_ENV !== "test") {
      console.log(`Socket connected: ${socket.id}`);
    }

    socket.on("disconnect", (reason) => {
      if (process.env.NODE_ENV !== "test") {
        console.log(`Socket disconnected (${socket.id}): ${reason}`);
      }
    });
  });

  return io;
};

/**
 * Returns the active Socket.io server instance for emitting live events.
 *
 * @returns {Server}
 */
const getIO = () => {
  if (!io) {
    throw new Error("Socket.io has not been initialized. Call initSocket first.");
  }
  return io;
};

export { initSocket, getIO };
