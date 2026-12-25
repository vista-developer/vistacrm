import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { UserAvatarsService } from './user-avatars.service';

const UUID = new ParseUUIDPipe({ version: '4' });

/** A new picture is a new id, so the answer never changes (plan 28d, 4.5). */
const IMAGE_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'private, max-age=31536000, immutable',
  'X-Content-Type-Options': 'nosniff',
  'Content-Disposition': 'inline',
  'Content-Security-Policy': "default-src 'none'; sandbox",
};

/** Routing only. Any signed-in person of the same company may see a colleague's picture. */
@Controller('user-avatars')
export class UserAvatarsController {
  constructor(private readonly avatars: UserAvatarsService) {}

  // The one route here that answers with an image, not the JSON envelope.
  @Get(':avatarId/content')
  @AuthenticatedOnly()
  async content(
    @CurrentUser() user: AuthUser,
    @Param('avatarId', UUID) avatarId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const image = await this.avatars.open(user, avatarId);
    for (const [name, value] of Object.entries(IMAGE_HEADERS)) {
      response.setHeader(name, value);
    }
    return new StreamableFile(image.stream, {
      type: image.contentType,
      length: image.size,
    });
  }
}
