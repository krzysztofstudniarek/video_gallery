// Reuse the existing project's service-role credential. Never print request/response payloads.
export async function configureMaintenance(env = process.env, send = fetch) {
  const ref = env.SUPABASE_PROJECT_REF;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!/^[a-z]{20}$/.test(ref ?? "") || !key || key.length < 20) {
    throw new Error("Maintenance requires the existing project ref and service-role key");
  }
  const base = `https://${ref}.supabase.co`;
  const response = await send(`${base}/rest/v1/rpc/studio_configure_maintenance`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_url: base, p_service_key: key }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Maintenance schedule configuration failed");
  }
  await response.body?.cancel();
  const status = await send(`${base}/rest/v1/rpc/studio_operations_status`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!status.ok || (await status.json()).configured !== true) {
    throw new Error("Maintenance schedule is not configured");
  }
}
