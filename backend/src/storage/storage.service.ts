import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';

/** Where uploaded files are written when STORAGE_DRIVER=local (the default). */
export const UPLOADS_DIR = join(process.cwd(), 'uploads');

/**
 * One place that decides where uploaded files live.
 *
 *   STORAGE_DRIVER=local   files go to ./uploads and are served from /files/...
 *   STORAGE_DRIVER=s3      reserved for S3 (needs the bucket details, see below)
 *
 * To switch to S3, implement `saveToS3` with the bucket, region and keys the
 * school provides (S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY,
 * and S3_PUBLIC_BASE_URL for the address files are read back from). Callers only
 * ever see the returned `url`, so nothing else has to change.
 */
@Injectable()
export class StorageService {
  private get driver() {
    return (process.env.STORAGE_DRIVER ?? 'local').toLowerCase();
  }

  /** Stores a file and returns the URL (or /files path) clients should use. */
  async save(folder: string, extension: string, buffer: Buffer): Promise<string> {
    const name = `${Date.now()}-${randomBytes(6).toString('hex')}${extension}`;

    if (this.driver === 's3') {
      return this.saveToS3(folder, name, buffer);
    }

    const dir = join(UPLOADS_DIR, folder);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name), buffer);
    return `/files/${folder}/${name}`;
  }

  private async saveToS3(_folder: string, _name: string, _buffer: Buffer): Promise<string> {
    throw new ServiceUnavailableException(
      'S3 storage is selected (STORAGE_DRIVER=s3) but has not been set up yet. Use STORAGE_DRIVER=local until the bucket details are added.',
    );
  }
}
