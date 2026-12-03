import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { UploadContentType, UploadTarget } from '@recall/shared';
import { newFileKey, type Storage } from './Storage.js';

/**
 * Production storage: the browser PUTs straight to S3 with a short-lived
 * presigned URL. CloudFront serves the bucket's files/ prefix at /files.
 */
export class S3Storage implements Storage {
  private client: S3Client;

  constructor(
    private readonly bucket: string,
    region: string,
  ) {
    this.client = new S3Client(region ? { region } : {});
  }

  async createUpload(contentType: UploadContentType, size: number): Promise<UploadTarget> {
    const key = newFileKey(contentType);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
    });
    const uploadUrl = await getSignedUrl(this.client, command, { expiresIn: 300 });
    return {
      uploadUrl,
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      fileUrl: `/${key}`,
    };
  }
}
