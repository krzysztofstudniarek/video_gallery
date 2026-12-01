import { databaseTarget } from "./database-target.mjs";

for (
  const name of [
    "SUPABASE_PROJECT_REF",
    "SUPABASE_ACCESS_TOKEN",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_DB_PASSWORD",
    "FRONTEND_ORIGIN",
    "SUPABASE_PUBLISHABLE_KEY",
  ]
) {
  if (!process.env[name]) throw new Error(`Missing deployment setting: ${name}`);
}
if (!/^[a-z]{20}$/.test(process.env.SUPABASE_PROJECT_REF)) throw new Error("Invalid project ref");
if (!process.env.SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_")) {
  throw new Error("Smoke checks must use a publishable key, never a privileged key");
}
const origin = new URL(process.env.FRONTEND_ORIGIN);
if (origin.protocol !== "https:" || origin.origin !== process.env.FRONTEND_ORIGIN) {
  throw new Error("Invalid frontend HTTPS origin");
}

databaseTarget(process.env);
console.log("Deployment configuration validated");
