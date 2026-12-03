import type { Config } from '../config.js';
import { LocalStorage } from './LocalStorage.js';
import { S3Storage } from './S3Storage.js';
import type { Storage } from './Storage.js';

export { isOwnFileUrl, type Storage } from './Storage.js';
export { LocalStorage } from './LocalStorage.js';

export function createStorage(config: Config): Storage {
  return config.storage === 's3'
    ? new S3Storage(config.s3Bucket, config.awsRegion)
    : new LocalStorage(config.uploadDir);
}
