import "dotenv/config";
import { readFile } from "node:fs/promises";
import { createStore } from "./db.js";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");
const store = createStore(process.env.DATABASE_URL);
try {
  await store.pool.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  console.log("Database ready.");
} finally {
  await store.close();
}
