import { handleApi, type AppEnv } from "./api";

export default {
  async fetch(request: Request, env: AppEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env);
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("LedgerFlow assets are unavailable. Run the Vite build first.", { status: 503 });
  },
};
