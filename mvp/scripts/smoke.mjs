const ref = process.env.SUPABASE_PROJECT_REF;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!/^[a-z]{20}$/.test(ref ?? "") || !key?.startsWith("sb_publishable_")) {
  throw new Error("Configure staging project ref and publishable key");
}
const base = `https://${ref}.supabase.co`;
const send = (path, options = {}) =>
  fetch(base + path, { ...options, signal: AbortSignal.timeout(15000) });
const health = await send("/functions/v1/health");
const body = await health.json();
if (!health.ok || body.application !== "videoalbum" || body.status !== "ok") {
  throw new Error("Health smoke failed");
}
const unauthorized = await send("/functions/v1/compatibility", {
  method: "POST",
  headers: { apikey: key },
});
if (unauthorized.status !== 401) throw new Error("Unauthenticated request was not rejected");
const youtube = await send("/functions/v1/youtube", {
  method: "POST",
  headers: { apikey: key, "Content-Type": "application/json" },
  body: JSON.stringify({ action: "start" }),
});
if (youtube.status !== 401) throw new Error("Anonymous YouTube consent was not rejected");
const account = await send("/functions/v1/account", {
  method: "POST",
  headers: { apikey: key, "Content-Type": "application/json" },
  body: JSON.stringify({ action: "delete", confirm: true }),
});
if (account.status !== 401) throw new Error("Anonymous account deletion was not rejected");
const library = await send("/functions/v1/channel-library", {
  method: "POST",
  headers: { apikey: key, "Content-Type": "application/json" },
  body: JSON.stringify({ action: "list" }),
});
if (library.status !== 401) throw new Error("Anonymous channel discovery was not rejected");
const share = await send("/functions/v1/share?token=invalid", { redirect: "manual" });
if (share.status !== 404) throw new Error("Invalid share was not rejected");
const table = await send("/rest/v1/spike_items?select=id&limit=1", { headers: { apikey: key } });
if (![401, 403].includes(table.status)) throw new Error("Anonymous table permissions smoke failed");

for (const endpoint of ["uploads", "studio"]) {
  const response = await send(`/functions/v1/${endpoint}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "create" }),
  });
  if (response.status !== 401) throw new Error(`Anonymous ${endpoint} request was not rejected`);
}

console.log("Staging smoke passed: health, JWT boundary, invalid share and anonymous table denial");
