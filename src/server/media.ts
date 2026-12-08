import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Turns the media URLs stored in spans (screenshots, run video) into URLs a
 * browser can load. Bucket credentials stay on the server.
 *
 * - http(s) and data: URLs are returned unchanged.
 * - s3://bucket/key and gs://bucket/key are presigned against the configured
 *   S3-compatible endpoint (AWS S3, MinIO, SeaweedFS, or GCS via its S3
 *   interoperability API with HMAC keys).
 */
export interface MediaResolver {
  resolve(url: string): Promise<string>;
}

export interface S3MediaConfig {
  endpoint?: string | undefined;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  ttlSeconds: number;
}

export class MediaError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 501 = 400,
  ) {
    super(message);
    this.name = "MediaError";
  }
}

export function parseBucketUrl(url: string): { scheme: "s3" | "gs"; bucket: string; key: string } | null {
  const match = /^(s3|gs):\/\/([^/]+)\/(.+)$/.exec(url);
  if (!match) return null;
  return { scheme: match[1] as "s3" | "gs", bucket: match[2]!, key: decodeURIComponent(match[3]!) };
}

export class DefaultMediaResolver implements MediaResolver {
  private readonly s3: S3Client | undefined;

  constructor(private readonly config: S3MediaConfig | undefined) {
    this.s3 = config
      ? new S3Client({
          region: config.region,
          ...(config.endpoint ? { endpoint: config.endpoint } : {}),
          forcePathStyle: config.forcePathStyle,
          credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
        })
      : undefined;
  }

  async resolve(url: string): Promise<string> {
    if (/^(https?:|data:)/i.test(url)) return url;
    const bucketUrl = parseBucketUrl(url);
    if (!bucketUrl) throw new MediaError(`Unsupported media URL: ${url.slice(0, 120)}`);
    if (!this.s3 || !this.config) {
      throw new MediaError(`Cannot sign ${bucketUrl.scheme}:// URLs: set MEDIA_S3_* in the server environment`, 501);
    }
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: bucketUrl.bucket, Key: bucketUrl.key }), {
      expiresIn: this.config.ttlSeconds,
    });
  }
}
