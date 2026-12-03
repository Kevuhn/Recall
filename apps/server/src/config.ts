import path from 'node:path';

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

const storage = process.env.STORAGE === 's3' ? 's3' : 'local';

export const config = {
  port: Number(process.env.SERVER_PORT ?? 8080),
  /** Allowed browser origins. Empty = same-origin only (Vite proxy / CloudFront). */
  corsOrigins: list(process.env.CORS_ORIGIN),
  storage,
  uploadDir: path.resolve(process.env.UPLOAD_DIR ?? './uploads'),
  s3Bucket: process.env.S3_BUCKET ?? '',
  awsRegion: process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION ?? '',
} as const;

if (config.storage === 's3' && !config.s3Bucket) {
  throw new Error('STORAGE=s3 requires S3_BUCKET to be set');
}

export type Config = typeof config;
