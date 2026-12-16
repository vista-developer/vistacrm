import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { RolesModule } from '../roles/roles.module';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';
import { UsersAccessService } from './users-access.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuthModule, RolesModule, AuditModule],
  controllers: [UsersController, TeamsController],
  providers: [UsersService, TeamsService, UsersAccessService],
  exports: [UsersService],
})
export class UsersModule {}
