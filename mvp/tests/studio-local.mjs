// Disposable Auth-issued JWT / REST / Edge coverage. Provider calls remain synthetic unit fixtures.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
export async function checkStudio({ config, admin }) {
  if (!["127.0.0.1", "localhost"].includes(new URL(config.API_URL).hostname)) {
    throw new Error("Local stack required");
  }
  const users = [];
  const assert = (condition, message) => {
    if (!condition) throw new Error(`Studio integration: ${message}`);
  };
  const checked = async (query, message) => {
    const result = await query;
    assert(!result.error, message);
    return result.data;
  };
  const rpc = (owner, name, args = {}) =>
    checked(admin.rpc(name, { p_owner: owner, ...args }), name);
  try {
    const accounts = [];
    for (let i = 0; i < 2; i++) {
      const email = `studio-${randomUUID()}@example.test`, password = randomUUID();
      const { user } = await checked(
        admin.auth.admin.createUser({ email, password, email_confirm: true }),
        "create synthetic identity",
      );
      users.push(user.id);
      const client = createClient(config.API_URL, config.ANON_KEY, {
        auth: { persistSession: false },
      });
      await checked(client.auth.signInWithPassword({ email, password }), "sign in");
      await checked(client.rpc("ensure_app_profile"), "profile");
      accounts.push({ client, owner: user.id, email, password });
    }
    const [a, b] = accounts;
    const album = await checked(
      a.client.from("albums").insert({
        title: "Client album",
        client_name: "Synthetic client",
        qr_size_mm: 30,
        orientation: "landscape",
        print_captions: false,
      }).select().single(),
      "create album/settings",
    );
    const connection = randomUUID();
    await rpc(a.owner, "studio_start_connection", {
      p_id: connection,
      p_hash: "f".repeat(64),
      p_cipher: "synthetic",
      p_key_id: "synthetic",
    });
    await rpc(a.owner, "studio_consume_connection", { p_hash: "f".repeat(64) });
    assert(
      await rpc(a.owner, "studio_save_connection", {
        p_id: connection,
        p_cipher: "synthetic",
        p_key_id: "synthetic",
        p_channel: "UC" + "s".repeat(22),
        p_title: "Synthetic channel",
      }),
      "save synthetic continuing grant",
    );
    const entry = await rpc(a.owner, "studio_assign", {
      p_album: album.id,
      p_connection: connection,
      p_provider: "synthetic48",
      p_title: "Provider title",
      p_visibility: "public",
      p_processing: "succeeded",
    });
    await checked(
      a.client.from("videos").update({ caption: "Independent caption" }).eq("id", entry),
      "edit authored caption",
    );
    const revision = (await checked(
      a.client.from("albums").select("revision").eq("id", album.id).single(),
      "read revision",
    )).revision;
    await checked(
      a.client.rpc("save_album_entries", {
        p_album: album.id,
        p_revision: revision,
        p_entries: [{ id: entry, caption: "Reordered caption" }],
      }),
      "atomic caption/order",
    );
    const foreign = await b.client.functions.invoke("studio", {
      body: { action: "album", albumId: album.id },
    });
    assert(
      foreign.error && !JSON.stringify(foreign.data).includes("Provider title"),
      "Edge rejects foreign album",
    );
    assert(
      (await checked(b.client.from("saved_video_associations").select("*"), "foreign REST"))
        .length === 0,
      "RLS hides saved links",
    );
    assert(
      (await a.client.from("saved_video_associations").update({
        verified_at: new Date().toISOString(),
      }).eq("video_id", entry)).error,
      "cannot forge trusted evidence",
    );
    assert(
      (await a.client.rpc("studio_connection", { p_owner: a.owner })).error,
      "cannot call backend credential RPC",
    );
    const unauthorized = await fetch(`${config.API_URL}/functions/v1/studio`, {
      method: "POST",
      body: JSON.stringify({ action: "connection" }),
    });
    assert(unauthorized.status === 401, "anonymous Edge boundary");
    let snapshot = await rpc(a.owner, "studio_album", { p_album: album.id });
    const prepared = await rpc(a.owner, "studio_prepare_export", {
      p_album: album.id,
      p_revision: snapshot.revision,
      p_since: new Date(Date.now() - 60000).toISOString(),
    });
    await checked(
      a.client.from("albums").update({ title: "Edited during export" }).eq("id", album.id),
      "concurrent edit",
    );
    assert(
      !(await checked(
        a.client.rpc("acknowledge_album_export", {
          p_album: album.id,
          p_snapshot: prepared.snapshotId,
        }),
        "stale export",
      )),
      "stale snapshot cannot mark edited album exported",
    );
    snapshot = await rpc(a.owner, "studio_album", { p_album: album.id });
    const fresh = await rpc(a.owner, "studio_prepare_export", {
      p_album: album.id,
      p_revision: snapshot.revision,
      p_since: new Date(Date.now() - 60000).toISOString(),
    });
    assert(
      await checked(
        a.client.rpc("acknowledge_album_export", {
          p_album: album.id,
          p_snapshot: fresh.snapshotId,
        }),
        "fresh export",
      ),
      "fresh acknowledgement",
    );
    await checked(a.client.auth.signOut(), "end session");
    const reopened = createClient(config.API_URL, config.ANON_KEY, {
      auth: { persistSession: false },
    });
    await checked(
      reopened.auth.signInWithPassword({ email: a.email, password: a.password }),
      "new authenticated session",
    );
    const restored = await checked(
      reopened.functions.invoke("studio", { body: { action: "album", albumId: album.id } }),
      "reopen Edge album",
    );
    assert(
      restored.entries[0].caption === "Reordered caption" &&
        restored.entries[0].association.visibility === "public" && restored.qr_size_mm === 30 &&
        !restored.print_captions && restored.status === "exported",
      "restore assignments, authored text, status/settings",
    );
    const staleOrder = await reopened.rpc("save_album_entries", {
      p_album: album.id,
      p_revision: 0,
      p_entries: [{ id: entry, caption: "Forged stale caption" }],
    });
    assert(staleOrder.error?.code === "40001", "conflicting reorder denied atomically");
    await checked(reopened.from("albums").delete().eq("id", album.id), "owner album deletion");
    assert(
      (await checked(reopened.from("saved_video_associations").select("*"), "deleted attachments"))
        .length === 0,
      "album deletion erases attachments",
    );
    assert(
      await rpc(a.owner, "studio_connection"),
      "album deletion retains independent ongoing consent",
    );
    await rpc(a.owner, "begin_account_deletion");
    assert(
      !(await rpc(a.owner, "studio_connection")),
      "account deletion immediately stops provider access",
    );
    assert(
      (await checked(
        admin.rpc("pending_provider_revocations", { p_owner: a.owner }),
        "revocation queue",
      )).length === 1,
      "scheduled revocation retry material survives deletion",
    );
  } finally {
    for (const id of users) {
      await checked(admin.auth.admin.deleteUser(id), "clean synthetic identity");
    }
  }
}
