import { AlbumStudio } from "./studio-handler.ts";
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { requireUser } from "./auth.ts";
import { dispatchAction } from "./youtube/actions.ts";
import { consentConfig, type Env, runtimeConfig } from "./youtube/config.ts";
import { safeError } from "./youtube/errors.ts";
import { corsHeaders, readJson } from "./youtube/http.ts";
import { parseAction } from "./youtube/inputs.ts";
import { workflowAction } from "./youtube/workflow.ts";
import { YoutubeRepository } from "./youtube/repository.ts";

export function youtubeHandler(env: Env, send: typeof fetch = fetch) {
  // Validate deployment configuration at startup, including explicit local origins.
  const config = runtimeConfig(env);
  const headers = { ...corsHeaders(config.origin), "Cache-Control": "no-store" };
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
  return async (request: Request) => {
    if (request.headers.get("Origin") && request.headers.get("Origin") !== config.origin) {
      return reply({ error: "origin_denied" }, 403);
    }
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
    try {
      const options = { auth: { persistSession: false }, global: { fetch: send } };
      const { user } = await requireUser(request, config, send);
      const body = await readJson(request) as Record<string, unknown>;
      const admin = createClient(config.supabaseUrl, config.serviceKey, options);
      if (
        body?.action === "complete" && typeof body.state === "string" && body.state.startsWith("s_")
      ) {
        return reply(await new AlbumStudio(admin, user.id, env, config.origin, send).act(body));
      }
      if (
        body && (["connect", "connection", "workflow_disconnect"].includes(String(body.action)) ||
          (body.action === "complete" && typeof body.state === "string" &&
            body.state.startsWith("w_")))
      ) {
        return reply(await workflowAction(body, admin, user.id, env, config.origin, send));
      }
      const input = parseAction(body);
      const repository = new YoutubeRepository(
        createClient(config.supabaseUrl, config.serviceKey, options),
        user.id,
      );
      return reply(
        await dispatchAction(input, repository, consentConfig(env, config.origin), send),
      );
    } catch (error) {
      // No provider responses, OAuth codes, tokens or session URLs in logs/errors.
      const result = safeError(error);
      return reply(result.body, result.status);
    }
  };
}
