import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  jsonb,
  pgTable,
  uuid,
  text,
  timestamp,
  boolean,
  integer,
  smallint,
} from "drizzle-orm/pg-core";
import type { Circuit } from "../shared/lobby";

if (existsSync(".env")) loadEnvFile();
export const enabled = process.env.ACCOUNTS_ENABLED === "1";
if (enabled && !process.env.DATABASE_URL)
  throw Error("Set DATABASE_URL for accounts");
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 8,
  connectionTimeoutMillis: 2500,
  statement_timeout: 5000,
  idleTimeoutMillis: 10000,
  allowExitOnIdle: true,
});
pool.on("error", () => console.error("PostgreSQL connection interrupted"));
export const db = drizzle(pool);
const date = (name: string) =>
  timestamp(name, { withTimezone: true }).notNull();
export const players = pgTable("players", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: text("username").notNull(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  controls: jsonb("controls").notNull().default({}),
  verified: boolean("verified").notNull().default(false),
  createdAt: date("created_at").defaultNow(),
});
const credential = () => ({
  digest: text("digest").primaryKey(),
  playerId: uuid("player_id").notNull(),
  expiresAt: date("expires_at"),
});
export const sessions = pgTable("sessions", credential());
export const tokens = pgTable("account_tokens", {
  ...credential(),
  purpose: text("purpose").notNull(),
});
export const races = pgTable("races", {
  id: uuid("id").primaryKey(),
  circuit: text("circuit").$type<Circuit>().notNull(),
  startedAt: date("started_at"),
  durationMs: integer("duration_ms"),
  competitors: smallint("competitors").notNull(),
});
export const results = pgTable("race_results", {
  raceId: uuid("race_id").notNull(),
  playerId: uuid("player_id").notNull(),
  position: smallint("position"),
  timeMs: integer("time_ms"),
  status: text("status")
    .$type<"finished" | "disconnected" | "timeout">()
    .notNull(),
});
