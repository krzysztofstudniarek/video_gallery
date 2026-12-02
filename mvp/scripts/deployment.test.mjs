import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const valid = {
  SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
  SUPABASE_ACCESS_TOKEN: "synthetic",
  SUPABASE_SERVICE_ROLE_KEY: "synthetic-existing-service-role-key",
  SUPABASE_DB_PASSWORD: "synthetic",
  SUPABASE_DB_POOLER_HOST: "aws-0-eu-central-1.pooler.supabase.com",
  FRONTEND_ORIGIN: "https://example.test",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic",
};
function check(overrides) {
  return spawnSync(process.execPath, ["scripts/preflight.mjs"], {
    env: { ...process.env, ...valid, ...overrides },
    encoding: "utf8",
  });
}
test("valid configuration passes without printing values", () => {
  const result = check({});
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "Deployment configuration validated");
});
test("reject missing or privileged smoke key", () => {
  assert.notEqual(check({ SUPABASE_PUBLISHABLE_KEY: "sb_secret_synthetic" }).status, 0);
  assert.notEqual(check({ SUPABASE_PUBLISHABLE_KEY: "" }).status, 0);
});
test("reject an invalid backend project ref", () => {
  assert.notEqual(check({ SUPABASE_PROJECT_REF: "https://another-project.supabase.co" }).status, 0);
});
test("reject missing credentials and path in CORS origin", () => {
  assert.notEqual(check({ SUPABASE_ACCESS_TOKEN: "" }).status, 0);
  assert.notEqual(check({ FRONTEND_ORIGIN: "https://example.test/video_gallery/" }).status, 0);
});

test("require an IPv4 session pooler host and reject URLs or direct hosts", () => {
  assert.notEqual(check({ SUPABASE_DB_POOLER_HOST: "" }).status, 0);
  assert.notEqual(
    check({ SUPABASE_DB_POOLER_HOST: "db.abcdefghijklmnopqrst.supabase.co" }).status,
    0,
  );
  assert.notEqual(
    check({ SUPABASE_DB_POOLER_HOST: "https://aws-0-eu-central-1.pooler.supabase.com" }).status,
    0,
  );
});
