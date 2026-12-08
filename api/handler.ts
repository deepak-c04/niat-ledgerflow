import { handleVercelRequest } from "../src/vercel-runtime.js";

const runtimeEnvironment = (globalThis as typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
}).process?.env ?? {};

export default {
  fetch(request: Request): Promise<Response> {
    return handleVercelRequest(request, {
      DATABASE_URL: runtimeEnvironment.DATABASE_URL,
      JWT_SECRET: runtimeEnvironment.JWT_SECRET,
      ADMIN_BOOTSTRAP_SECRET: runtimeEnvironment.ADMIN_BOOTSTRAP_SECRET,
      VERCEL_OIDC_TOKEN: runtimeEnvironment.VERCEL_OIDC_TOKEN,
    });
  },
};
