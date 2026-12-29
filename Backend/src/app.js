import "dotenv/config";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger.config.js";

import { errorHandler } from "./middlewares/error.middleware.js";
import { apiLimiter } from "./middlewares/rateLimiter.middleware.js";

import adminRoutes from "./routes/admin.routes.js";
import appointmentRoutes from "./routes/appointment.routes.js";
import authRoutes from "./routes/auth.routes.js";
import billingRoutes from "./routes/billing.routes.js";
import diagnosticRoutes from "./routes/diagnostic.routes.js";
import notificationRoutes from "./routes/notification.routes.js";

import { ApiError } from "./utils/ApiError.js";
import { ApiResponse } from "./utils/ApiResponse.js";

const app = express();

// Trust first reverse proxy so rate limiters and audit IPs resolve actual client IPs
app.set("trust proxy", 1);

const corsOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
.map((origin) => origin.trim().replace(/\/+$/, ""))
.filter(Boolean);

// Set security HTTP headers
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: false,
  })
);

// Configure CORS with credentials support
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || corsOrigins.includes("*") || corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new ApiError(403, "Origin not allowed by CORS"));
    },
    credentials: true,
  })
);

// Parse JSON and URL-encoded bodies up to 1 MB
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Parse incoming cookies
app.use(cookieParser());

// Apply rate limiting across /api routes
app.use("/api", apiLimiter);

app.get("/", (_req, res) => {
  res.status(200).json(new ApiResponse(200, { docs: "/api-docs", health: "/health" }, "Medicore API is running"));
});

// Health check endpoint
app.get("/health", (_req, res) => {
  res.status(200).json(
    new ApiResponse(
      200,
      {
        status: "ok",
        environment: process.env.NODE_ENV || "development",
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      },
      "Server is healthy"
    )
  );
});



// Swagger API documentation UI
app.get("/api-docs.json", (req, res) => res.json(swaggerSpec));
app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    explorer: true,
    customSiteTitle: "Medicore API Docs",
  })
);

// Mount versioned API route groups
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/appointments", appointmentRoutes);
app.use("/api/v1/diagnostics", diagnosticRoutes);
app.use("/api/v1/billing", billingRoutes);
app.use("/api/v1/notifications", notificationRoutes);

// Catch unmatched routes and forward 404 to the global error handler
app.use((req, _res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
});

// Global error-handling middleware
app.use(errorHandler);

export { app };
export default app;
