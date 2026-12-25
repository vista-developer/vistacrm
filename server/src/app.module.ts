import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { AppController } from './app.controller';
import { AccountsModule } from './accounts/accounts.module';
import { AuthModule } from './auth/auth.module';
import { ContactsModule } from './contacts/contacts.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { createValidationPipe } from './common/validation.pipe';
import { PermissionGuard } from './common/guards/permission.guard';
import { ActivitiesModule } from './activities/activities.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { CatalogModule } from './catalog/catalog.module';
import { ConversionModule } from './conversion/conversion.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { SearchModule } from './search/search.module';
import { AuditLogModule } from './audit/audit-log.module';
import { ImportsModule } from './imports/imports.module';
import { ReportsModule } from './reports/reports.module';
import { DealsModule } from './deals/deals.module';
import { FollowUpsModule } from './follow-ups/follow-ups.module';
import { QuotationsModule } from './quotations/quotations.module';
import { ProformasModule } from './proformas/proformas.module';
import { QuotationTemplatesModule } from './quotation-templates/quotation-templates.module';
import { BrandingModule } from './branding/branding.module';
import { LeadsModule } from './leads/leads.module';
import { MetaLeadsModule } from './meta-leads/meta-leads.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OnlinePaymentsModule } from './online-payments/online-payments.module';
import { RemindersModule } from './reminders/reminders.module';
import { BillingModule } from './billing/billing.module';
import { ClientsModule } from './clients/clients.module';
import { OwnershipModule } from './ownership/ownership.module';
import { PipelinesModule } from './pipelines/pipelines.module';
import { PrismaModule } from './prisma/prisma.module';
import { RolesModule } from './roles/roles.module';
import { SettingsModule } from './settings/settings.module';
import { LeadSourcesModule } from './lead-sources/lead-sources.module';
import { TagsModule } from './tags/tags.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    RolesModule,
    UsersModule,
    TagsModule,
    LeadSourcesModule,
    PipelinesModule,
    SettingsModule,
    AccountsModule,
    ContactsModule,
    CatalogModule,
    DealsModule,
    LeadsModule,
    ConversionModule,
    ActivitiesModule,
    AttachmentsModule,
    FollowUpsModule,
    BrandingModule,
    QuotationTemplatesModule,
    OnlinePaymentsModule,
    QuotationsModule,
    ProformasModule,
    OwnershipModule,
    NotificationsModule,
    RemindersModule,
    BillingModule,
    ClientsModule,
    DashboardModule,
    SearchModule,
    ImportsModule,
    AuditLogModule,
    ReportsModule,
    MetaLeadsModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class AppModule {}
