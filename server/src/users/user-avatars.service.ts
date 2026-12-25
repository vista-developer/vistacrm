import {
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import {
  AVATAR_SIDE_PX,
  AVATAR_STORED_MAX_BYTES,
  AVATAR_UPLOAD_MAX_BYTES,
  AVATAR_UPLOAD_MAX_PIXELS,
  AVATAR_WEBP_QUALITY,
} from '../common/constants';
import {
  describeError,
  describeStorageError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { detectFileType } from '../common/file-type';
import { imageSize } from '../common/image-size';
import type { AuthUser } from '../common/types/auth-user';
import type { Prisma } from '../generated/prisma/client';
import { PdfBusyError, PdfRenderError } from '../pdf/pdf.errors';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload } from '../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  StorageFileMissingError,
  type StorageProvider,
} from '../storage/storage.types';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import { MSG_AVATAR_TOO_LARGE } from './avatar-upload';
import type {
  AvatarDownload,
  PreparedAvatar,
  UploadedAvatarFile,
} from './users-avatar.types';

export const MSG_AVATAR_NO_FILE = 'Choose a picture';
export const MSG_AVATAR_TYPE = 'Use a PNG, JPEG or WebP picture';
export const MSG_AVATAR_UNUSABLE =
  "This picture can't be used. Save it as PNG, JPEG or WebP, at most 4096 pixels on each side";
export const MSG_AVATAR_BUSY =
  "Pictures can't be processed right now. Try again in a moment";
export const MSG_AVATAR_NOT_SAVED = 'The picture could not be saved. Try again';
export const MSG_AVATAR_NOT_FOUND = 'Picture not found';

const ACCEPTED_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
];

type Actor = { companyId: string; id: string };

/**
 * Profile pictures (plan 28d, 5.3): the checks and the re-encoding before
 * anything is stored, the row swap inside the caller's transaction, and the
 * content for the image route. The callers (`ProfileService`, `UsersService`)
 * own the user lock and every permission check.
 */
@Injectable()
export class UserAvatarsService implements OnModuleInit {
  private readonly logger = new Logger(UserAvatarsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pdf: PdfService,
    private readonly cleanup: FileCleanupService,
    private readonly stored: StoredContentRegistry,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  /** The clean-up job keeps the content of every picture row. */
  onModuleInit(): void {
    this.stored.register({
      key: 'user-avatars',
      isUsed: async (storageKey) =>
        (await this.prisma.userAvatar.findFirst({
          where: { storageKey },
          select: { id: true },
        })) !== null,
    });
  }

  /**
   * Every refusal happens before anything is stored (size, real bytes,
   * dimensions); then Chromium re-encodes the picture to a square, the
   * clean-up row is written and the content saved with no transaction open.
   * The caller must end with `replaceWithin` in its transaction, or `abandon`.
   */
  async prepare(
    companyId: string,
    userId: string,
    file: UploadedAvatarFile | undefined,
  ): Promise<PreparedAvatar> {
    if (file === undefined || file.buffer.length === 0) {
      throw fieldError('file', MSG_AVATAR_NO_FILE);
    }
    if (file.buffer.length > AVATAR_UPLOAD_MAX_BYTES) {
      throw new PayloadTooLargeException(MSG_AVATAR_TOO_LARGE);
    }
    const detected = detectFileType(file.originalname, file.buffer);
    if (detected === null || !ACCEPTED_TYPES.includes(detected.contentType)) {
      throw fieldError('file', MSG_AVATAR_TYPE);
    }
    const size = imageSize(file.buffer);
    if (
      size === null ||
      size.width > AVATAR_UPLOAD_MAX_PIXELS ||
      size.height > AVATAR_UPLOAD_MAX_PIXELS
    ) {
      throw fieldError('file', MSG_AVATAR_UNUSABLE);
    }
    let square;
    try {
      square = await this.pdf.squareImage(
        file.buffer,
        detected.contentType,
        AVATAR_SIDE_PX,
        AVATAR_WEBP_QUALITY,
      );
    } catch (error) {
      if (error instanceof PdfBusyError || error instanceof PdfRenderError) {
        throw new ServiceUnavailableException(MSG_AVATAR_BUSY);
      }
      throw error;
    }
    if (square === null || square.bytes.length > AVATAR_STORED_MAX_BYTES) {
      throw fieldError('file', MSG_AVATAR_UNUSABLE);
    }

    const extension = square.contentType === 'image/webp' ? 'webp' : 'png';
    const prepared: PreparedAvatar = {
      userId,
      storageKey: `users/${companyId}/avatars/${userId}/${randomUUID()}.${extension}`,
      contentType: square.contentType,
      byteSize: square.bytes.length,
      width: AVATAR_SIDE_PX,
      height: AVATAR_SIDE_PX,
      sha256: createHash('sha256').update(square.bytes).digest('hex'),
    };
    await this.cleanup.expect(prepared.storageKey);
    try {
      await this.storage.save(
        prepared.storageKey,
        square.bytes,
        prepared.contentType,
      );
    } catch (error) {
      this.logger.error(
        `[user-avatars:prepare] storage write failed: ${describeStorageError(error)}`,
      );
      await this.abandon(companyId, prepared);
      throw new InternalServerErrorException(MSG_AVATAR_NOT_SAVED);
    }
    return prepared;
  }

  /**
   * In the caller's transaction, after it locked the user: the old row goes
   * (its content becomes due), the new row is created and its clean-up row
   * settled, and the audit row is written. Returns the old storage key to
   * remove after the commit, or null.
   */
  async replaceWithin(
    tx: Prisma.TransactionClient,
    actor: Actor,
    prepared: PreparedAvatar,
  ): Promise<string | null> {
    const old = await tx.userAvatar.findUnique({
      where: { userId: prepared.userId },
      select: { id: true, storageKey: true, sha256: true },
    });
    if (old !== null) {
      await tx.userAvatar.delete({
        where: { id: old.id },
        select: { id: true },
      });
      await this.cleanup.dueNowWithin(tx, old.storageKey);
    }
    const row = await tx.userAvatar.create({
      data: {
        companyId: actor.companyId,
        userId: prepared.userId,
        storageKey: prepared.storageKey,
        contentType: prepared.contentType,
        byteSize: prepared.byteSize,
        width: prepared.width,
        height: prepared.height,
        sha256: prepared.sha256,
        createdById: actor.id,
      },
      select: { id: true },
    });
    if (!(await this.cleanup.settleWithin(tx, prepared.storageKey))) {
      // The job took it during a very slow request: the content may be gone.
      throw new InternalServerErrorException(MSG_AVATAR_NOT_SAVED);
    }
    await this.audit.record(tx, actor, [
      {
        action: 'user.avatar_changed',
        entityId: prepared.userId,
        ...(old === null
          ? {}
          : { before: { avatarId: old.id, sha256: old.sha256 } }),
        after: {
          avatarId: row.id,
          sha256: prepared.sha256,
          byteSize: prepared.byteSize,
          contentType: prepared.contentType,
        },
      },
    ]);
    return old?.storageKey ?? null;
  }

  /**
   * In the caller's transaction, after it locked the user: deletes the
   * picture. Returns the storage key to remove after the commit, or null when
   * there was no picture (nothing is written).
   */
  async removeWithin(
    tx: Prisma.TransactionClient,
    actor: Actor,
    userId: string,
  ): Promise<string | null> {
    const old = await tx.userAvatar.findUnique({
      where: { userId },
      select: { id: true, storageKey: true, sha256: true },
    });
    if (old === null) return null;
    await tx.userAvatar.delete({ where: { id: old.id }, select: { id: true } });
    await this.cleanup.dueNowWithin(tx, old.storageKey);
    await this.audit.record(tx, actor, [
      {
        action: 'user.avatar_removed',
        entityId: userId,
        before: { avatarId: old.id, sha256: old.sha256 },
      },
    ]);
    return old.storageKey;
  }

  /**
   * After a failed save: claim the clean-up row and remove the content. When
   * the row was in fact saved (only the answer was lost) returns its id.
   */
  async abandon(
    companyId: string,
    prepared: PreparedAvatar,
  ): Promise<string | null> {
    const survivor = await settleFailedUpload(
      this.cleanup,
      prepared.storageKey,
      () =>
        this.prisma.userAvatar.findFirst({
          where: { storageKey: prepared.storageKey, companyId },
          select: { id: true },
        }),
      (error) => {
        this.logger.error(
          `[user-avatars:abandon] could not settle the upload: ${describeError(error)}`,
        );
      },
    );
    return survivor?.id ?? null;
  }

  /** After the commit. A failure leaves a file nobody can reach, for the job. */
  async removeContent(key: string | null): Promise<void> {
    if (key === null) return;
    try {
      await this.cleanup.remove(key);
    } catch (error) {
      this.logger.error(
        `[user-avatars:removeContent] content not removed: ${describeError(error)}`,
      );
    }
  }

  /** The picture for the image route: any signed-in person of the same company. */
  async open(user: AuthUser, avatarId: string): Promise<AvatarDownload> {
    try {
      const row = await this.prisma.userAvatar.findFirst({
        where: { id: avatarId, companyId: user.companyId },
        select: { storageKey: true, contentType: true, byteSize: true },
      });
      if (row === null) throw new NotFoundException(MSG_AVATAR_NOT_FOUND);
      try {
        const opened = await this.storage.open(row.storageKey);
        return {
          stream: opened.stream,
          contentType: row.contentType,
          size: row.byteSize,
        };
      } catch (error) {
        if (error instanceof StorageFileMissingError) {
          this.logger.error(
            `[user-avatars:open] content missing avatar=${avatarId}`,
          );
          throw new NotFoundException(MSG_AVATAR_NOT_FOUND);
        }
        throw error;
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(`[user-avatars:open] ${describeError(error)}`);
      throw new InternalServerErrorException('Failed to load the picture');
    }
  }
}
