import { Logger, type OnModuleInit } from '@nestjs/common';
import {
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  realpath,
  unlink,
} from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { STORAGE_TMP_MAX_AGE_HOURS } from '../common/constants';
import { describeStorageError } from '../common/errors/describe-error';
import {
  StorageFileMissingError,
  StorageKeyError,
  type OpenedFile,
  type StorageProvider,
} from './storage.types';

const TMP_SUFFIX = '.tmp';
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

function hasCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === code
  );
}

/**
 * Private files under one folder on the server's disk. Keys are built by the
 * server only; this class still refuses any key that resolves outside the
 * root. Nothing here is ever served statically.
 */
export class LocalDiskStorage implements StorageProvider, OnModuleInit {
  private readonly logger = new Logger(LocalDiskStorage.name);
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  /** Removes half-written files left by a crash; never touches complete ones. */
  onModuleInit(): void {
    void this.removeStaleTempFiles(this.root).catch((error: unknown) => {
      this.logger.warn(
        `[storage:cleanup] could not clean temp files: ${describeStorageError(error)}`,
      );
    });
  }

  async save(key: string, data: Buffer): Promise<void> {
    const target = this.resolveKey(key);
    const temp = `${target}${TMP_SUFFIX}`;
    await this.createDirectories(dirname(target));
    const handle = await open(temp, 'wx', FILE_MODE);
    try {
      try {
        await handle.writeFile(data);
      } finally {
        await handle.close();
      }
      await rename(temp, target);
    } catch (error) {
      await unlink(temp).catch(() => undefined);
      throw error;
    }
  }

  async open(key: string): Promise<OpenedFile> {
    const target = this.resolveKey(key);
    let handle;
    try {
      await this.assertRealPathInside(target);
      handle = await open(target, 'r');
    } catch (error) {
      if (hasCode(error, 'ENOENT') || hasCode(error, 'EISDIR')) {
        throw new StorageFileMissingError();
      }
      throw error;
    }
    try {
      const info = await handle.stat();
      if (!info.isFile()) throw new StorageFileMissingError();
      return { stream: handle.createReadStream(), size: info.size };
    } catch (error) {
      await handle.close().catch(() => undefined);
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const target = this.resolveKey(key);
    try {
      await this.assertRealPathInside(target);
      await unlink(target);
    } catch (error) {
      if (!hasCode(error, 'ENOENT')) throw error;
      // Already gone, unless the whole folder is missing (a disk that is not
      // mounted): then this throws, so the cleanup keeps trying.
      await lstat(this.root);
    }
  }

  /** The absolute path of a key, or a StorageKeyError when it leaves the root. */
  resolveKey(key: string): string {
    if (key === '' || key.includes('\0') || isAbsolute(key)) {
      throw new StorageKeyError();
    }
    const target = resolve(this.root, key);
    const path = relative(this.root, target);
    if (path === '' || path.startsWith('..') || isAbsolute(path)) {
      throw new StorageKeyError();
    }
    return target;
  }

  private async assertRealPathInside(target: string): Promise<void> {
    const root = await realpath(this.root);
    const actual = await realpath(target);
    const path = relative(root, actual);
    if (path === '' || path.startsWith('..') || isAbsolute(path)) {
      throw new StorageKeyError();
    }
  }

  private async createDirectories(folder: string): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: DIR_MODE });
    let current = this.root;
    for (const part of relative(this.root, folder)
      .split(/[\\/]/)
      .filter(Boolean)) {
      current = join(current, part);
      await mkdir(current, { mode: DIR_MODE }).catch((error: unknown) => {
        if (!hasCode(error, 'EEXIST')) throw error;
      });
      const info = await lstat(current);
      if (!info.isDirectory() || info.isSymbolicLink())
        throw new StorageKeyError();
      await this.assertRealPathInside(current);
    }
  }

  private async removeStaleTempFiles(folder: string): Promise<void> {
    const limit = Date.now() - STORAGE_TMP_MAX_AGE_HOURS * 60 * 60 * 1000;
    let names: string[];
    try {
      names = await readdir(folder);
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return;
      throw error;
    }
    for (const name of names) {
      const path = join(folder, name);
      const info = await lstat(path).catch(() => null);
      if (info === null || info.isSymbolicLink()) continue;
      if (info.isDirectory()) {
        await this.removeStaleTempFiles(path);
      } else if (
        info.isFile() &&
        name.endsWith(TMP_SUFFIX) &&
        info.mtimeMs < limit
      ) {
        await unlink(path).catch(() => undefined);
      }
    }
  }
}
