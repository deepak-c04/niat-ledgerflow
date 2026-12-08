import { handleApi, type AppEnv, type DatabaseLike } from "./api.js";
import { createNeonDatabase } from "./neon-database.js";
import { createVercelAi, VERCEL_MODEL_ID } from "./vercel-ai.js";

export interface VercelRuntimeEnvironment {
  DATABASE_URL?: string;
  JWT_SECRET?: string;
  ADMIN_BOOTSTRAP_SECRET?: string;
  VERCEL_OIDC_TOKEN?: string;
}

export interface VercelRuntimeFactories {
  createDatabase: (databaseUrl: string) => DatabaseLike;
  createAi: (oidcToken: string) => AppEnv["AI"];
}

const defaultFactories: VercelRuntimeFactories = {
  createDatabase: createNeonDatabase,
  createAi: createVercelAi,
};

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return ["postgres:", "postgresql:"].includes(url.protocol) && Boolean(url.hostname && url.pathname.length > 1);
  } catch {
    return false;
  }
}

export function createVercelAppEnv(
  source: VercelRuntimeEnvironment,
  factories: VercelRuntimeFactories = defaultFactories,
): AppEnv {
  if (!source.DATABASE_URL || !isPostgresUrl(source.DATABASE_URL)) {
    throw new Error("A valid PostgreSQL database URL is required.");
  }
  const ai = source.VERCEL_OIDC_TOKEN?.trim() ? factories.createAi(source.VERCEL_OIDC_TOKEN) : undefined;
  return {
    DB: factories.createDatabase(source.DATABASE_URL),
    AI: ai,
    JWT_SECRET: source.JWT_SECRET,
    ADMIN_BOOTSTRAP_SECRET: source.ADMIN_BOOTSTRAP_SECRET,
    modelId: VERCEL_MODEL_ID,
    databaseProvider: "Neon Postgres",
    aiProvider: "Vercel AI Gateway · NVIDIA",
    hostedSyntheticOnly: true,
  };
}

function serviceUnavailable(): Response {
  return new Response(JSON.stringify({ error: "LedgerFlow could not reach its configured database or runtime." }), {
    status: 503,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export async function handleVercelRequest(
  request: Request,
  source: VercelRuntimeEnvironment,
  factories: VercelRuntimeFactories = defaultFactories,
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const routedPath = url.searchParams.get("__api_path");
    if (routedPath) {
      url.searchParams.delete("__api_path");
      url.pathname = `/api/${routedPath.replace(/^\/+/, "")}`;
      request = new Request(url, request);
    }
    const requestSource = {
      ...source,
      VERCEL_OIDC_TOKEN: request.headers.get("x-vercel-oidc-token") ?? source.VERCEL_OIDC_TOKEN,
    };
    return await handleApi(request, createVercelAppEnv(requestSource, factories));
  } catch {
    return serviceUnavailable();
  }
}
