import { randomUUID } from 'node:crypto';
import { UPLOAD_CONTENT_TYPES, type UploadContentType, type UploadTarget } from '@recall/shared';

export interface Storage {
  /** Returns where and how the browser should upload a file. */
  createUpload(contentType: UploadContentType, size: number): Promise<UploadTarget>;
}

/** Object key, which is also the URL path: files/<uuid>.<ext> */
export function newFileKey(contentType: UploadContentType): string {
  return `files/${randomUUID()}.${UPLOAD_CONTENT_TYPES[contentType]}`;
}

const FILE_URL = /^\/files\/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$/;

/** True if a URL has the shape of a file this server handed out an upload slot for. */
export function isOwnFileUrl(url: string): boolean {
  return FILE_URL.test(url);
}
