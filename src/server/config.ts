import type { S3MediaConfig } from "./media";

export interface Config {
  port: number;
  phoenixUrl: string;
  phoenixApiKey: string | undefined;
  defaultProject: string;
  media: S3MediaConfig | undefined;
}

function loadDotEnv(): void {
  try {
    process.loadEnvFile(".env");
  } catch {
    // No .env file: rely on the real environment.
  }
}

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function loadConfig(): Config {
  loadDotEnv();
  const accessKeyId = env("MEDIA_S3_ACCESS_KEY_ID");
  const secretAccessKey = env("MEDIA_S3_SECRET_ACCESS_KEY");
  return {
    port: Number(env("PORT") ?? 8787),
    phoenixUrl: env("PHOENIX_URL") ?? "http://localhost:6006",
    phoenixApiKey: env("PHOENIX_API_KEY"),
    defaultProject: env("PHOENIX_PROJECT_NAME") ?? "default",
    media:
      accessKeyId && secretAccessKey
        ? {
            endpoint: env("MEDIA_S3_ENDPOINT"),
            region: env("MEDIA_S3_REGION") ?? "us-east-1",
            accessKeyId,
            secretAccessKey,
            forcePathStyle: (env("MEDIA_S3_FORCE_PATH_STYLE") ?? "true") !== "false",
            ttlSeconds: Number(env("MEDIA_URL_TTL_SECONDS") ?? 900),
          }
        : undefined,
  };
}
