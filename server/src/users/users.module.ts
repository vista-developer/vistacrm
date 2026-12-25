import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { PdfModule } from '../pdf/pdf.module';
import { RolesModule } from '../roles/roles.module';
import { StorageModule } from '../storage/storage.module';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { UserAvatarsController } from './user-avatars.controller';
import { UserAvatarsService } from './user-avatars.service';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';
import { AdminPasswordThrottlerGuard } from '../common/guards/admin-password-throttler.guard';
import { MailModule } from '../mail/mail.module';
import { UsersAccessService } from './users-access.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [
    MailModule,
    AuthModule,
    RolesModule,
    AuditModule,
    PdfModule,
    StorageModule,
  ],
  controllers: [
    UsersController,
    TeamsController,
    ProfileController,
    UserAvatarsController,
  ],
  providers: [
    UsersService,
    TeamsService,
    UsersAccessService,
    ProfileService,
    UserAvatarsService,
    AdminPasswordThrottlerGuard,
  ],
  exports: [UsersService],
})
export class UsersModule {}
