import { createGateway, generateText } from "ai";

export const VERCEL_MODEL_ID = "nvidia/nemotron-3.5-lightning-free";
export const VERCEL_MODEL_PROVIDER = "nvidia";
export const VERCEL_MAX_PROMPT_CHARS = 12_000;
export const VERCEL_MAX_OUTPUT_TOKENS = 400;

interface ModelMessage {
  role: string;
  content: string;
}

interface AiInput {
  messages?: ModelMessage[];
}

interface GenerateSettings {
  model: unknown;
  system: string;
  prompt: string;
  temperature: number;
  maxOutputTokens: number;
  maxRetries: number;
  providerOptions: { gateway: { only: string[] } };
}

type Generate = (settings: GenerateSettings) => Promise<{ text: string }>;
type GatewayFactory = (options: { apiKey: string }) => (modelId: string) => unknown;

const generateWithSdk = generateText as unknown as Generate;
const createPinnedGateway = createGateway as unknown as GatewayFactory;

export function createVercelAi(
  oidcToken: string,
  generate: Generate = generateWithSdk,
  gatewayFactory: GatewayFactory = createPinnedGateway,
) {
  if (!oidcToken.trim()) throw new Error("Vercel OIDC token is unavailable.");
  const model = gatewayFactory({ apiKey: oidcToken })(VERCEL_MODEL_ID);

  return {
    modelId: VERCEL_MODEL_ID,
    async run(requestedModel: string, input: Record<string, unknown>): Promise<{ response: string }> {
      if (requestedModel !== VERCEL_MODEL_ID) throw new Error("Hosted AI model is not allowlisted.");
      const messages = Array.isArray(input.messages) ? input.messages as ModelMessage[] : [];
      const systemMessage = messages.find((message) => message.role === "system");
      const userMessage = messages.find((message) => message.role === "user");
      if (!systemMessage || !userMessage || typeof userMessage.content !== "string") {
        throw new Error("Hosted AI requires one bounded system and user prompt.");
      }
      if (systemMessage.content.length + userMessage.content.length > VERCEL_MAX_PROMPT_CHARS) {
        throw new Error("Hosted AI prompt exceeds the configured size limit.");
      }

      const result = await generate({
        model,
        system: systemMessage.content,
        prompt: userMessage.content,
        temperature: 0.1,
        maxOutputTokens: VERCEL_MAX_OUTPUT_TOKENS,
        maxRetries: 0,
        providerOptions: { gateway: { only: [VERCEL_MODEL_PROVIDER] } },
      });
      return { response: result.text };
    },
  };
}
