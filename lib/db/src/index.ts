import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

const dbUrl = process.env.DATABASE_URL;

// Neon, Supabase, and most hosted Postgres use SSL.
// Docker containers (e.g. Pterodactyl) don't have the provider's CA cert,
// so we use rejectUnauthorized:false which still encrypts the connection
// but skips certificate chain verification.
const useSsl = dbUrl.includes("sslmode=") || dbUrl.includes("neon.tech") || dbUrl.includes("supabase");

export const pool = new Pool({
  connectionString: dbUrl,
  ssl: useSsl ? { rejectUnauthorized: false } : undefined,
});

export const db = drizzle(pool, { schema });

export * from "./schema";
