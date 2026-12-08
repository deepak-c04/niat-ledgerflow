import { handleVercelRequest } from "../src/vercel-runtime";

export default {
  fetch(request: Request): Promise<Response> {
    return handleVercelRequest(request, {
      DATABASE_URL: process.env.DATABASE_URL,
      JWT_SECRET: process.env.JWT_SECRET,
      ADMIN_BOOTSTRAP_SECRET: process.env.ADMIN_BOOTSTRAP_SECRET,
      VERCEL_OIDC_TOKEN: process.env.VERCEL_OIDC_TOKEN,
    });
  },
};
