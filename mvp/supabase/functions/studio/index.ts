import { studioHandler } from "../_shared/studio-handler.ts";
Deno.serve(studioHandler((name) => Deno.env.get(name)));
