import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.118.0";
import { terminalProviderAuthorization } from "./provider-authorization.ts";
import { requireUser } from "./auth.ts";
import { ChannelLibrary, validVideoId } from "./channel-library.ts";
import { isUuid } from "./upload-policy.ts";
import { consentConfig, type Env, requireConsent, runtimeConfig } from "./youtube/config.ts";
import { hash, randomSecret, seal, unseal } from "./youtube/crypto.ts";
import { ActionError } from "./youtube/errors.ts";
import { GoogleClient } from "./youtube/google-client.ts";
import { authorizeUrl, scopes } from "./youtube/google.ts";
import { corsHeaders, readJson } from "./youtube/http.ts";
import { revokePending } from "./account-handler.ts";

type Connection = {
  id: string;
  key_id: string;
  refresh_cipher: string;
  channel_id: string;
  channel_title: string;
  expires_at: string;
};
type Association = {
  video_id: string;
  provider_video_id: string;
  connection_id: string;
};
type Album = {
  revision: number;
  authored_revision: number;
  entries: { id: string; association: Association | null }[];
};
const allowedErrors = new Set([
  "account_unavailable",
  "album_unavailable",
  "album_changed",
  "entry_unavailable",
  "reconnect_youtube",
  "disconnect_first",
  "duplicate_assignment",
  "video_not_ready",
  "video_capacity",
  "album_capacity",
  "no_ready_entries",
  "verification_required",
]);

// All provider IDs/verification evidence supplied to privileged RPCs originates in this worker.
export class AlbumStudio {
  constructor(
    private admin: SupabaseClient,
    private owner: string,
    private env: Env,
    private origin: string,
    private send: typeof fetch,
  ) {}
  async rpc(name: string, args: Record<string, unknown> = {}) {
    const result = await this.admin.rpc(name, { p_owner: this.owner, ...args });
    if (result.error) {
      throw new ActionError(
        allowedErrors.has(result.error.message) ? result.error.message : "studio_unavailable",
        409,
      );
    }
    return result.data;
  }
  private key(id: string): string {
    const keys = JSON.parse(this.env("YOUTUBE_TOKEN_KEYS_JSON") ?? "{}");
    if (!Object.hasOwn(keys, id) || typeof keys[id] !== "string") {
      throw new ActionError("studio_not_configured", 503);
    }
    return keys[id];
  }
  private google(send = this.send) {
    return new GoogleClient(
      requireConsent(consentConfig(
        (name) => name === "YOUTUBE_TOKEN_KEY_B64" ? "workflow-key-ring" : this.env(name),
        this.origin,
      )),
      send,
    );
  }
  async connection(id?: string): Promise<Connection> {
    const c = await this.rpc("studio_connection", { p_id: id ?? null });
    if (!c || Date.parse(c.expires_at) <= Date.now()) {
      throw new ActionError("reconnect_youtube", 409);
    }
    return c;
  }
  async disconnect(id?: string) {
    await this.rpc("studio_disconnect", { p_id: id ?? null });
  }
  // Gate every outgoing request, then gate every database write again after the response.
  async provider(id?: string) {
    const c = await this.connection(id);
    const guarded: typeof fetch = async (url, init) => {
      const live = await this.connection(c.id);
      if (live.channel_id !== c.channel_id) throw new ActionError("reconnect_youtube", 409);
      const response = await this.send(url, init);
      if (
        terminalProviderAuthorization(
          response.status,
          response.status === 403 ? await response.clone().json().catch(() => null) : null,
        )
      ) {
        await this.disconnect(c.id);
        throw new ActionError("reconnect_youtube", 409);
      }
      return response;
    };
    const google = this.google(guarded);
    let token;
    try {
      token = await google.refresh(
        await unseal(
          this.key(c.key_id),
          this.owner,
          `workflow:${c.id}:refresh:${c.key_id}`,
          c.refresh_cipher,
        ),
      );
    } catch (error) {
      if (error instanceof Error && error.message === "reconnect_youtube") {
        await this.disconnect(c.id);
      }
      throw error;
    }
    if (typeof token.refresh_token === "string" && token.refresh_token) {
      const active = this.env("YOUTUBE_TOKEN_ACTIVE_KEY_ID") ?? c.key_id;
      if (
        !await this.rpc("studio_rotate_connection", {
          p_id: c.id,
          p_previous_cipher: c.refresh_cipher,
          p_key_id: active,
          p_cipher: await seal(
            this.key(active),
            this.owner,
            `workflow:${c.id}:refresh:${active}`,
            token.refresh_token,
          ),
        })
      ) throw new ActionError("reconnect_youtube", 409);
    } else {
      // Also rotate envelope encryption independently of Google's refresh-token rotation.
      const active = this.env("YOUTUBE_TOKEN_ACTIVE_KEY_ID");
      if (active && active !== c.key_id) {
        const refresh = await unseal(
          this.key(c.key_id),
          this.owner,
          `workflow:${c.id}:refresh:${c.key_id}`,
          c.refresh_cipher,
        );
        if (
          !await this.rpc("studio_rotate_connection", {
            p_id: c.id,
            p_previous_cipher: c.refresh_cipher,
            p_key_id: active,
            p_cipher: await seal(
              this.key(active),
              this.owner,
              `workflow:${c.id}:refresh:${active}`,
              refresh,
            ),
          })
        ) throw new ActionError("reconnect_youtube", 409);
      }
    }
    const channel = await google.channel(token.access_token);
    if (channel.id !== c.channel_id) {
      await this.disconnect(c.id);
      throw new ActionError("channel_changed", 409);
    }
    if (
      !await this.rpc("studio_refresh_connection", {
        p_id: c.id,
        p_channel: channel.id,
        p_title: channel.title,
      })
    ) throw new ActionError("reconnect_youtube", 409);
    return { c, library: new ChannelLibrary(token.access_token, c.channel_id, guarded) };
  }
  async refresh(entries: Association[], id?: string) {
    const { c, library } = await this.provider(id);
    const selected = entries.filter((s) => s.connection_id === c.id);
    for (let offset = 0; offset < selected.length; offset += 50) {
      const chunk = selected.slice(offset, offset + 50);
      const ids = [...new Set(chunk.map((s) => s.provider_video_id))];
      // Maintenance must see Private/processing as states, and erase missing/foreign videos.
      const items = await library.inspect(ids);
      for (const entry of chunk) {
        const item = items.find((row) => row.id === entry.provider_video_id);
        if (
          !await this.rpc("studio_refresh_entry", {
            p_entry: entry.video_id,
            p_connection: c.id,
            p_provider: entry.provider_video_id,
            p_title: item?.title ?? "",
            p_visibility: item?.visibility ?? "private",
            p_processing: item?.processing ?? "failed",
            p_missing: !item,
            p_thumbnail: item?.thumbnailUrl ?? null,
            p_duration: item?.durationSeconds ?? null,
          })
        ) throw new ActionError("album_changed", 409);
      }
    }
  }
  async act(input: Record<string, unknown>) {
    if (input.action === "connection") {
      const c = await this.rpc("studio_connection");
      return {
        connected: !!c,
        connectionId: c?.id ?? null,
        channel: c ? { id: c.channel_id, title: c.channel_title } : null,
        refreshDeadline: c?.expires_at ?? null,
        continuingConsent: !!c,
      };
    }
    if (input.action === "disconnect") {
      await this.rpc("disconnect_youtube_workflows");
      const revoked = await revokePending(this.admin, this.env, this.send, this.owner);
      return { disconnected: true, providerRevocationPending: !revoked };
    }
    if (input.action === "connect") {
      if (input.continuingConsent !== true) {
        throw new ActionError("continuing_consent_required", 400);
      }
      const active = this.env("YOUTUBE_TOKEN_ACTIVE_KEY_ID");
      if (!active || !/^[A-Za-z0-9_-]{1,100}$/.test(active)) {
        throw new ActionError("studio_not_configured", 503);
      }
      const config = requireConsent(consentConfig(
        (name) => name === "YOUTUBE_TOKEN_KEY_B64" ? "workflow-key-ring" : this.env(name),
        this.origin,
      ));
      const redirect = new URL(config.redirect);
      if (redirect.pathname !== "/" || redirect.search !== "?youtube_callback=1" || redirect.hash) {
        throw new ActionError("studio_not_configured", 503);
      }
      const state = `s_${randomSecret()}`, verifier = randomSecret(), id = crypto.randomUUID();
      await this.rpc("studio_start_connection", {
        p_id: id,
        p_hash: await digest(state),
        p_key_id: active,
        p_cipher: await seal(
          this.key(active),
          this.owner,
          `workflow:${id}:verifier:${active}`,
          verifier,
        ),
      });
      return {
        authorization_url: authorizeUrl(
          config.clientId,
          config.redirect,
          state,
          await hash(verifier),
        ),
      };
    }
    if (input.action === "complete") {
      if (
        typeof input.state !== "string" || !/^s_[A-Za-z0-9_-]{43}$/.test(input.state) ||
        typeof input.code !== "string" || !input.code || input.code.length > 4096
      ) {
        throw new ActionError("invalid_consent", 400);
      }
      const attempt = await this.rpc("studio_consume_connection", {
        p_hash: await digest(input.state),
      });
      if (!attempt) throw new ActionError("consent_expired_or_used", 400);
      const google = this.google(async (url, init) => {
        if (await this.rpc("studio_pending_connection", { p_id: attempt.id }) !== true) {
          throw new ActionError("consent_expired_or_used", 409);
        }
        return this.send(url, init);
      });
      const tokens = await google.exchange(
        input.code,
        await unseal(
          this.key(attempt.key_id),
          this.owner,
          `workflow:${attempt.id}:verifier:${attempt.key_id}`,
          attempt.verifier_cipher,
        ),
      );
      try {
        if (
          !scopes.every((scope) => String(tokens.scope ?? "").split(" ").includes(scope)) ||
          !tokens.refresh_token
        ) throw new ActionError("consent_missing_permissions", 409);
        // Disconnect during code exchange must prevent a subsequent channel API request.
        const live = await this.admin.rpc("studio_pending_connection", {
          p_owner: this.owner,
          p_id: attempt.id,
        });
        if (live.error || live.data !== true) throw new ActionError("consent_expired_or_used", 409);
        const channel = await google.channel(tokens.access_token);
        if (
          !await this.rpc("studio_save_connection", {
            p_id: attempt.id,
            p_key_id: attempt.key_id,
            p_channel: channel.id,
            p_title: channel.title,
            p_cipher: await seal(
              this.key(attempt.key_id),
              this.owner,
              `workflow:${attempt.id}:refresh:${attempt.key_id}`,
              tokens.refresh_token,
            ),
          })
        ) throw new ActionError("consent_expired_or_used", 409);
        return { connected: true, channel, continuingConsent: true };
      } catch (error) {
        // Best effort revoke newly exchanged material even if a concurrent deletion won.
        if (tokens.refresh_token) {
          await this.rpc("studio_queue_orphan_token", {
            p_id: attempt.id,
            p_key_id: attempt.key_id,
            p_cipher: await seal(
              this.key(attempt.key_id),
              this.owner,
              `workflow:${attempt.id}:refresh:${attempt.key_id}`,
              tokens.refresh_token,
            ),
          });
          await revokePending(this.admin, this.env, this.send, this.owner);
        }
        throw error;
      }
    }
    if (input.action === "list") {
      if (
        input.pageToken !== undefined &&
        (typeof input.pageToken !== "string" || input.pageToken.length > 512)
      ) {
        throw new ActionError("invalid_request", 400);
      }
      const { c, library } = await this.provider();
      const result = await library.page(input.pageToken as string | undefined);
      await this.connection(c.id);
      return { connectionId: c.id, ...result };
    }
    if (!isUuid(input.albumId)) throw new ActionError("invalid_album", 400);
    const albumId = input.albumId;
    if (input.action === "album") return this.rpc("studio_album", { p_album: albumId });
    if (input.action === "prepare_upload") {
      const c = await this.connection();
      return {
        workflowId: await this.rpc("studio_prepare_upload", {
          p_album: albumId,
          p_connection: c.id,
        }),
      };
    }
    if (input.action === "assign" || input.action === "reassign") {
      if (
        !validVideoId(input.providerVideoId) || !Number.isSafeInteger(input.revision) ||
        (input.action === "reassign" && !isUuid(input.entryId))
      ) {
        throw new ActionError("invalid_request", 400);
      }
      const { c, library } = await this.provider();
      const { items } = await library.verify([input.providerVideoId]);
      await this.connection(c.id);
      return {
        entryId: await this.rpc("studio_assign", {
          p_album: albumId,
          p_connection: c.id,
          p_provider: items[0].id,
          p_title: items[0].title,
          p_visibility: items[0].visibility,
          p_thumbnail: items[0].thumbnailUrl,
          p_duration: items[0].durationSeconds,
          p_processing: "succeeded",
          p_entry: input.action === "reassign" ? input.entryId : null,
          p_revision: input.revision,
        }),
      };
    }
    if (input.action === "unassign") {
      if (!isUuid(input.entryId) || !Number.isSafeInteger(input.revision)) {
        throw new ActionError("invalid_request", 400);
      }
      return {
        unassigned: await this.rpc("studio_unassign", {
          p_album: albumId,
          p_entry: input.entryId,
          p_revision: input.revision,
        }),
      };
    }
    if (input.action === "prepare_export") {
      const since = new Date().toISOString();
      const album: Album = await this.rpc("studio_album", { p_album: albumId });
      await this.refresh(album.entries.flatMap((v) => v.association ? [v.association] : []));
      const current: Album = await this.rpc("studio_album", { p_album: albumId });
      if (current.authored_revision !== album.authored_revision) {
        throw new ActionError("album_changed", 409);
      }
      return this.rpc("studio_prepare_export", {
        p_album: albumId,
        p_revision: current.revision,
        p_since: since,
      });
    }
    throw new ActionError("invalid_action", 400);
  }
}
async function digest(state: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function studioHandler(env: Env, send: typeof fetch = fetch) {
  const config = runtimeConfig(env);
  const headers = { ...corsHeaders(config.origin), "Cache-Control": "no-store" };
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
  return async (request: Request) => {
    if (request.headers.has("Origin") && request.headers.get("Origin") !== config.origin) {
      return reply({ error: "origin_denied" }, 403);
    }
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
    try {
      const maintenance = request.headers.get("Authorization") === `Bearer ${config.serviceKey}`;
      const identity = maintenance ? null : await requireUser(request, config, send);
      const input = await readJson(request, 32 * 1024) as Record<string, unknown>;
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new ActionError("invalid_request", 400);
      }
      const admin = createClient(config.supabaseUrl, config.serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: send },
      });
      if (maintenance) {
        if (input.action !== "maintenance") throw new ActionError("invalid_action", 400);
        if ((await admin.rpc("studio_expire")).error) {
          throw new ActionError("maintenance_failed", 503);
        }
        const claimed = await admin.rpc("studio_claim_maintenance");
        if (claimed.error) throw new ActionError("maintenance_failed", 503);
        let processed = 0, failed = 0;
        for (const row of claimed.data) {
          const studio = new AlbumStudio(admin, row.owner, env, config.origin, send);
          let ok = false;
          try {
            const entries = await studio.rpc("studio_maintenance_entries", {
              p_connection: row.id,
            });
            await studio.refresh(entries, row.id);
            ok = true;
            processed++;
          } catch {
            failed++;
          }
          await studio.rpc("studio_note_maintenance", { p_connection: row.id, p_ok: ok });
        }
        return reply({ processed, failed, retryNeeded: failed > 0 });
      }
      if (input.action === "maintenance") throw new ActionError("forbidden", 403);
      return reply(
        await new AlbumStudio(admin, identity!.user.id, env, config.origin, send).act(input),
      );
    } catch (error) {
      if (error instanceof ActionError) return reply({ error: error.code }, error.status);
      return reply({
        error: error instanceof Error && error.message === "reconnect_youtube"
          ? "reconnect_youtube"
          : "studio_unavailable",
      }, 502);
    }
  };
}
