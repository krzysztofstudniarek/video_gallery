import { terminalProviderAuthorization } from "../supabase/functions/_shared/provider-authorization.ts";
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { AlbumStudio, studioHandler } from "../supabase/functions/_shared/studio-handler.ts";
import { base64, seal } from "../supabase/functions/_shared/youtube/crypto.ts";
const owner = "00000000-0000-4000-8000-000000000048";
const album = "10000000-0000-4000-8000-000000000048";
const connection = "20000000-0000-4000-8000-000000000048";
const entry = "30000000-0000-4000-8000-000000000048";
const key = base64(new Uint8Array(32).fill(48)), channel = "UC" + "s".repeat(22);
function assert(value: unknown): asserts value {
  if (!value) throw new Error("Studio assertion failed");
}
async function rejected(action: () => Promise<unknown>, code: string) {
  try {
    await action();
  } catch (error) {
    assert(error instanceof Error && error.message === code);
    return;
  }
  throw new Error("Expected rejection");
}
async function fixture(options: {
  visibility?: string;
  processing?: boolean;
  foreign?: boolean;
  missing?: boolean;
  revoke?: boolean;
  disconnectDuringFetch?: boolean;
  rotate?: boolean;
} = {}) {
  let live = true;
  const calls: { name: string; body: Record<string, unknown> }[] = [];
  const row = {
    id: connection,
    channel_id: channel,
    channel_title: "Channel",
    key_id: "k1",
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    refresh_cipher: await seal(
      key,
      owner,
      `workflow:${connection}:refresh:k1`,
      "synthetic-refresh",
    ),
  };
  const env = (name: string) =>
    ({
      FRONTEND_ORIGIN: "https://example.test",
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon",
      SUPABASE_SERVICE_ROLE_KEY: "service",
      YOUTUBE_CLIENT_ID: "client",
      YOUTUBE_CLIENT_SECRET: "secret",
      YOUTUBE_REDIRECT_URI: "https://example.test/?youtube_callback=1",
      YOUTUBE_TOKEN_KEYS_JSON: JSON.stringify({ k1: key, k2: key }),
      YOUTUBE_TOKEN_ACTIVE_KEY_ID: options.rotate ? "k2" : "k1",
    } as Record<string, string>)[name];
  const send: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const name = url.pathname.split("/").pop()!;
    const body = url.pathname.includes("/rpc/") ? JSON.parse(String(init?.body)) : {};
    calls.push({ name, body });
    if (url.pathname === "/auth/v1/user") return Response.json({ id: owner });
    if (name === "current_app_session") {
      return Response.json({ active: true, deletion_requested: false });
    }
    if (url.pathname.includes("/rpc/")) {
      if (name === "studio_connection") return Response.json(live ? row : null);
      if (name === "studio_disconnect") {
        live = false;
        return Response.json(null);
      }
      if (name === "studio_album") {
        return Response.json({
          revision: 12,
          entries: [{
            id: entry,
            association: {
              video_id: entry,
              provider_video_id: "synthetic48",
              connection_id: connection,
            },
          }],
        });
      }
      if (name === "studio_assign") {
        assert(
          live && body.p_owner === owner && body.p_provider === "synthetic48" &&
            body.p_visibility === (options.visibility ?? "public"),
        );
        return Response.json(entry);
      }
      if (name === "studio_prepare_export") {
        assert(body.p_revision === 12 && typeof body.p_since === "string");
        return Response.json({
          snapshotId: "snapshot",
          revision: 12,
          entries: [{ id: entry, destination: "https://www.youtube.com/watch?v=synthetic48" }],
          excluded: [],
        });
      }
      if (name === "studio_maintenance_entries") return Response.json([]);
      return Response.json(true);
    }
    assert(init?.redirect === "error");
    if (url.hostname === "oauth2.googleapis.com") {
      assert(new URLSearchParams(String(init?.body)).get("refresh_token") === "synthetic-refresh");
      return options.revoke
        ? Response.json({ error: "invalid_grant" }, { status: 400 })
        : Response.json({ access_token: "transient-access" });
    }
    assert(new Headers(init?.headers).get("Authorization") === "Bearer transient-access");
    if (name === "channels") {
      return Response.json({
        items: [{
          id: channel,
          snippet: { title: "Channel" },
          contentDetails: { relatedPlaylists: { uploads: "owned-uploads" } },
        }],
      });
    }
    if (name === "videos") {
      if (options.disconnectDuringFetch) live = false;
      return Response.json({
        items: options.missing ? [] : [{
          id: "synthetic48",
          snippet: { channelId: options.foreign ? "foreign" : channel, title: "Provider title" },
          status: {
            privacyStatus: options.visibility ?? "public",
            uploadStatus: options.processing ? "uploaded" : "processed",
          },
          processingDetails: { processingStatus: options.processing ? "processing" : "succeeded" },
        }],
      });
    }
    throw new Error("Unexpected synthetic request");
  };
  const admin = createClient("https://project.supabase.co", "service", {
    auth: { persistSession: false },
    global: { fetch: send },
  });
  return {
    studio: new AlbumStudio(admin, owner, env, "https://example.test", send),
    handler: studioHandler(env, send),
    calls,
  };
}
Deno.test("studio verifies actual Public/Unlisted ownership and ignores forged URLs and flags", async () => {
  for (const visibility of ["public", "unlisted"]) {
    const f = await fixture({ visibility });
    const result = await f.studio.act({
      action: "assign",
      albumId: album,
      providerVideoId: "synthetic48",
      revision: 12,
      destination: "https://evil.test",
      verified: true,
      ownerId: "other",
    });
    assert("entryId" in result && result.entryId === entry);
    const write = f.calls.find((c) => c.name === "studio_assign")!;
    assert(write.body.p_title === "Provider title" && !Object.hasOwn(write.body, "destination"));
  }
  for (
    const options of [{ visibility: "private" }, { foreign: true }, { processing: true }, {
      missing: true,
    }]
  ) {
    const f = await fixture(options);
    await rejected(
      () =>
        f.studio.act({
          action: "assign",
          albumId: album,
          providerVideoId: "synthetic48",
          revision: 12,
        }),
      "channel_selection_changed",
    );
    assert(!f.calls.some((c) => c.name === "studio_assign"));
  }
});
Deno.test("disconnect during verification and terminal authorization rejection cannot attach provider data", async () => {
  const f = await fixture({ disconnectDuringFetch: true });
  await rejected(
    () =>
      f.studio.act({
        action: "assign",
        albumId: album,
        providerVideoId: "synthetic48",
        revision: 12,
      }),
    "reconnect_youtube",
  );
  assert(!f.calls.some((c) => c.name === "studio_assign"));
  const r = await fixture({ revoke: true });
  await rejected(
    () => r.studio.act({ action: "prepare_export", albumId: album }),
    "reconnect_youtube",
  );
  assert(
    r.calls.some((c) => c.name === "studio_disconnect") &&
      !r.calls.some((c) => c.name === "videos"),
  );
});
Deno.test("export revalidates retained fields, captures a revision, and erases missing videos", async () => {
  const f = await fixture();
  await f.studio.act({ action: "prepare_export", albumId: album });
  assert(
    f.calls.findIndex((c) => c.name === "videos") <
      f.calls.findIndex((c) => c.name === "studio_prepare_export"),
  );
  const p = await fixture({ visibility: "private" });
  await p.studio.act({ action: "prepare_export", albumId: album });
  assert(p.calls.find((c) => c.name === "studio_refresh_entry")?.body.p_visibility === "private");
  const m = await fixture({ missing: true });
  await m.studio.act({ action: "prepare_export", albumId: album });
  assert(m.calls.find((c) => c.name === "studio_refresh_entry")?.body.p_missing === true);
});
Deno.test("encryption rotation does not extend retained video deadlines and browser requests cannot run maintenance", async () => {
  const f = await fixture({ rotate: true });
  await f.studio.act({ action: "prepare_export", albumId: album });
  const rotation = f.calls.find((c) => c.name === "studio_rotate_connection")!;
  assert(rotation.body.p_key_id === "k2" && !Object.hasOwn(rotation.body, "p_expires_at"));
  const request = (body: unknown, auth = true) =>
    new Request("https://project.supabase.co/functions/v1/studio", {
      method: "POST",
      headers: auth ? { Authorization: "Bearer synthetic" } : {},
      body: JSON.stringify(body),
    });
  assert((await f.handler(request({ action: "album", albumId: album }, false))).status === 401);
  assert((await f.handler(request({ action: "maintenance" }))).status === 403);
  assert(
    (await f.handler(
      request({
        action: "assign",
        albumId: album,
        providerVideoId: "https://evil.test",
        revision: 12,
      }),
    )).status === 400,
  );
  assert((await f.handler(request({ action: "connect" }))).status === 400);
});

Deno.test("continuing consent uses one-use PKCE and cannot make a channel request after disconnect during exchange", async () => {
  for (const interrupted of [false, true]) {
    let attempt: Record<string, string> | null = null, live = true, channels = 0, orphaned = false;
    const env = (name: string) =>
      ({
        FRONTEND_ORIGIN: "https://example.test",
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_ANON_KEY: "anon",
        SUPABASE_SERVICE_ROLE_KEY: "service",
        YOUTUBE_CLIENT_ID: "client",
        YOUTUBE_CLIENT_SECRET: "secret",
        YOUTUBE_REDIRECT_URI: "https://example.test/?youtube_callback=1",
        YOUTUBE_TOKEN_KEYS_JSON: JSON.stringify({ k1: key }),
        YOUTUBE_TOKEN_ACTIVE_KEY_ID: "k1",
      } as Record<string, string>)[name];
    const send: typeof fetch = async (input, init) => {
      const url = new URL(String(input)), name = url.pathname.split("/").pop();
      const body = url.pathname.includes("/rpc/") ? JSON.parse(String(init?.body)) : {};
      if (name === "studio_start_connection") {
        assert(
          body.p_owner === owner && body.p_hash.length === 64 &&
            !body.p_cipher.includes("verifier"),
        );
        attempt = body;
        return Response.json(null);
      }
      if (name === "studio_consume_connection") {
        if (!attempt || attempt.p_hash !== body.p_hash) return Response.json(null);
        const result = {
          id: attempt.p_id,
          key_id: attempt.p_key_id,
          verifier_cipher: attempt.p_cipher,
        };
        attempt = null;
        return Response.json(result);
      }
      if (name === "studio_pending_connection") return Response.json(live);
      if (name === "studio_save_connection") return Response.json(live);
      if (name === "studio_queue_orphan_token") {
        orphaned = true;
        return Response.json(null);
      }
      if (name === "pending_provider_revocations") return Response.json([]);
      if (url.hostname === "oauth2.googleapis.com") {
        const form = new URLSearchParams(String(init?.body));
        assert(
          form.get("grant_type") === "authorization_code" &&
            /^[A-Za-z0-9_-]{43}$/.test(form.get("code_verifier") ?? ""),
        );
        if (interrupted) live = false;
        return Response.json({
          access_token: "transient-access",
          refresh_token: "synthetic-refresh",
          scope:
            "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
        });
      }
      if (name === "channels") {
        channels++;
        return Response.json({ items: [{ id: channel, snippet: { title: "Synthetic channel" } }] });
      }
      throw new Error("Unexpected consent request");
    };
    const admin = createClient("https://project.supabase.co", "service", {
      auth: { persistSession: false },
      global: { fetch: send },
    });
    const studio = new AlbumStudio(admin, owner, env, "https://example.test", send);
    const started = await studio.act({ action: "connect", continuingConsent: true });
    assert("authorization_url" in started);
    const state = new URL(String(started.authorization_url)).searchParams.get("state");
    if (interrupted) {
      await rejected(
        () => studio.act({ action: "complete", state, code: "synthetic" }),
        "consent_expired_or_used",
      );
      assert(channels === 0 && orphaned);
    } else {
      const completed = await studio.act({ action: "complete", state, code: "synthetic" });
      assert("connected" in completed && completed.connected && channels === 1 && !orphaned);
    }
    await rejected(
      () => studio.act({ action: "complete", state, code: "synthetic" }),
      "consent_expired_or_used",
    );
  }
});

Deno.test("terminal authorization is distinct from quota or project failure", () => {
  assert(terminalProviderAuthorization(401));
  assert(
    terminalProviderAuthorization(403, {
      error: { errors: [{ reason: "insufficientPermissions" }] },
    }),
  );
  assert(!terminalProviderAuthorization(403, { error: { errors: [{ reason: "quotaExceeded" }] } }));
  assert(!terminalProviderAuthorization(503, { error: { errors: [{ reason: "authError" }] } }));
});
