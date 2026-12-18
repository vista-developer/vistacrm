import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { CatalogService } from './catalog.service';
import type {
  CatalogOptions,
  CurrencyOptions,
  Paginated,
  ServiceItem,
  ServicePackageItem,
  VatSplitResult,
} from './catalog.types';
import {
  CatalogVatSplitDto,
  CreatePackageDto,
  CreateServiceDto,
  ListCatalogDto,
  OrderPackagesDto,
  OrderServicesDto,
  UpdatePackageDto,
  UpdateServiceDto,
} from './dto/catalog.dto';

const MODULE = PermissionModule.CATALOG;
const UUID = new ParseUUIDPipe({ version: '4' });

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  // --- services --------------------------------------------------------------

  @Get('services')
  @RequirePermission(MODULE, 'view')
  listServices(
    @CurrentUser() user: AuthUser,
    @Query() query: ListCatalogDto,
  ): Promise<Paginated<ServiceItem>> {
    return this.catalog.listServices(user, query);
  }

  @Post('services')
  @RequirePermission(MODULE, 'create')
  createService(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateServiceDto,
  ): Promise<ServiceItem> {
    return this.catalog.createService(user, dto);
  }

  // Declared before ':id' so "order" is never read as an id.
  @Put('services/order')
  @HttpCode(200)
  @RequirePermission(MODULE, 'edit')
  orderServices(
    @CurrentUser() user: AuthUser,
    @Body() dto: OrderServicesDto,
  ): Promise<Paginated<ServiceItem>> {
    return this.catalog.orderServices(user, dto);
  }

  @Patch('services/:id')
  @RequirePermission(MODULE, 'edit')
  updateService(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateServiceDto,
  ): Promise<ServiceItem> {
    return this.catalog.updateService(user, id, dto);
  }

  @Post('services/:id/archive')
  @HttpCode(200)
  @RequirePermission(MODULE, 'edit')
  archiveService(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', UUID) id: string,
  ): Promise<ServiceItem> {
    return this.catalog.archiveService(user, id);
  }

  @Post('services/:id/unarchive')
  @HttpCode(200)
  @RequirePermission(MODULE, 'edit')
  unarchiveService(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', UUID) id: string,
  ): Promise<ServiceItem> {
    return this.catalog.unarchiveService(user, id);
  }

  @Delete('services/:id')
  @HttpCode(200)
  @RequirePermission(MODULE, 'delete')
  deleteService(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', UUID) id: string,
  ): Promise<{ id: string }> {
    return this.catalog.deleteService(user, id);
  }

  // --- packages --------------------------------------------------------------

  @Get('packages')
  @RequirePermission(MODULE, 'view')
  listPackages(
    @CurrentUser() user: AuthUser,
    @Query() query: ListCatalogDto,
  ): Promise<Paginated<ServicePackageItem>> {
    return this.catalog.listPackages(user, query);
  }

  @Post('packages')
  @RequirePermission(MODULE, 'create')
  createPackage(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePackageDto,
  ): Promise<ServicePackageItem> {
    return this.catalog.createPackage(user, dto);
  }

  @Put('packages/order')
  @HttpCode(200)
  @RequirePermission(MODULE, 'edit')
  orderPackages(
    @CurrentUser() user: AuthUser,
    @Body() dto: OrderPackagesDto,
  ): Promise<Paginated<ServicePackageItem>> {
    return this.catalog.orderPackages(user, dto);
  }

  @Patch('packages/:id')
  @RequirePermission(MODULE, 'edit')
  updatePackage(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdatePackageDto,
  ): Promise<ServicePackageItem> {
    return this.catalog.updatePackage(user, id, dto);
  }

  @Post('packages/:id/archive')
  @HttpCode(200)
  @RequirePermission(MODULE, 'edit')
  archivePackage(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', UUID) id: string,
  ): Promise<ServicePackageItem> {
    return this.catalog.archivePackage(user, id);
  }

  @Post('packages/:id/unarchive')
  @HttpCode(200)
  @RequirePermission(MODULE, 'edit')
  unarchivePackage(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', UUID) id: string,
  ): Promise<ServicePackageItem> {
    return this.catalog.unarchivePackage(user, id);
  }

  @Delete('packages/:id')
  @HttpCode(200)
  @RequirePermission(MODULE, 'delete')
  deletePackage(
    @CurrentUser() user: AuthUser,
    @Body() _dto: EmptyBodyDto,
    @Param('id', UUID) id: string,
  ): Promise<{ id: string }> {
    return this.catalog.deletePackage(user, id);
  }

  // --- pickers and previews --------------------------------------------------

  @Get('currencies')
  @RequirePermission(MODULE, 'view')
  currencies(@CurrentUser() user: AuthUser): Promise<CurrencyOptions> {
    return this.catalog.currencies(user);
  }

  @Get('options')
  @RequirePermission(MODULE, 'view')
  options(@CurrentUser() user: AuthUser): Promise<CatalogOptions> {
    return this.catalog.options(user.companyId);
  }

  @Post('vat-split')
  @HttpCode(200)
  @RequirePermission(MODULE, 'view')
  vatSplit(
    @CurrentUser() user: AuthUser,
    @Body() dto: CatalogVatSplitDto,
  ): Promise<VatSplitResult> {
    return this.catalog.previewVat(user, dto);
  }
}
