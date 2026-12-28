import swaggerUi from "swagger-ui-express";

const port = process.env.PORT || 5000;

/**
 * OpenAPI 3.0 specification stub for the MediCore API.
 */
const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "MediCore API",
    version: "1.0.0",
    description:
      "API documentation stub for the MediCore multi-branch healthcare backend.",
  },
  servers: [
    {
      url: `http://localhost:${port}`,
      description: "Local development server",
    },
  ],
  tags: [
    { name: "System" },
    { name: "Auth" },
    { name: "Admin" },
    { name: "Appointments" },
    { name: "Diagnostics" },
    { name: "Billing" },
    { name: "Notifications" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "accessToken",
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["System"],
        summary: "Server health check",
        responses: {
          200: {
            description: "Backend service is running",
          },
        },
      },
    },
  },
};

export { swaggerSpec, swaggerUi };
