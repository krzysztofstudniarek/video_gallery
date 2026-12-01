import test from "node:test";
import assert from "node:assert/strict";
import { configureMaintenance } from "./configure-maintenance.mjs";
test("maintenance configuration targets the same deployed project and fails closed", async () => {
  const ref = "a".repeat(20), key = "existing-service-role-key";
  const env = { SUPABASE_PROJECT_REF: ref, SUPABASE_SERVICE_ROLE_KEY: key };
  const calls = [];
  await configureMaintenance(env, async (url, init) => {
    calls.push(url);
    assert.equal(new URL(url).origin, `https://${ref}.supabase.co`);
    assert.equal(init.redirect, "error");
    if (url.endsWith("studio_configure_maintenance")) {
      assert.deepEqual(JSON.parse(init.body), {
        p_url: `https://${ref}.supabase.co`,
        p_service_key: key,
      });
    }
    return Response.json(url.endsWith("studio_operations_status") ? { configured: true } : null);
  });
  assert.equal(calls.length, 2);
  await assert.rejects(
    () => configureMaintenance(env, async () => Response.json({}, { status: 403 })),
    /configuration failed/,
  );
  await assert.rejects(
    () => configureMaintenance({ ...env, SUPABASE_SERVICE_ROLE_KEY: undefined }),
    /existing project/,
  );
});
