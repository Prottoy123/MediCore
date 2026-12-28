import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Store PrismaClient on globalThis to prevent multiple instances during dev hot reloads
const globalForPrisma = globalThis;

const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// Disconnect Prisma cleanly when the process receives a shutdown signal
const handlePrismaShutdown = async () => {
  await prisma.$disconnect();
};

if (!globalForPrisma.prismaShutdownRegistered) {
  process.once("SIGINT", handlePrismaShutdown);
  process.once("SIGTERM", handlePrismaShutdown);
  globalForPrisma.prismaShutdownRegistered = true;
}

export { prisma };
export default prisma;
