import "dotenv/config";

import { PrismaClient } from "@prisma/client";

// Share a single Prisma client throughout the application.
// Avoid creating a new database connection in every route.
export const db = new PrismaClient();