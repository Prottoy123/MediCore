import "dotenv/config";
import http from "http";
import { app } from "./app.js";
import { prisma } from "./config/prisma.config.js";
import { initSocket } from "./config/socket.config.js";

const PORT = process.env.PORT || 5000;

const server = http.createServer(app);
const io = initSocket(server);

server.on("error", (error) => {
  console.error("HTTP server error:", error);
  process.exit(1);
});

/**
 * Verifies the PostgreSQL connection via Prisma before starting the HTTP server.
 */
const startServer = async () => {
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    console.log("PostgreSQL database connected successfully");

    server.listen(PORT, () => {
      console.log(
        `MediCore backend running on port ${PORT} (${process.env.NODE_ENV || "development"})`
      );
    });
  } catch (error) {
    console.error("Database connection check failed on startup:", error);
    await prisma.$disconnect().catch(() => {});
    process.exit(1);
  }
};

// Close Socket.io and HTTP server gracefully on shutdown signals
const shutdown = (signal) => {
  console.log(`Received ${signal}. Shutting down server...`);
  io.close(() => {
    process.exit(0);
  });
};

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

startServer();
