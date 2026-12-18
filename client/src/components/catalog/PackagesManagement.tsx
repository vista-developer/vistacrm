"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CatalogListView,
  type CatalogListState,
} from "@/components/catalog/CatalogListView";
import {
  ArchiveCatalogItemDialog,
  DeleteCatalogItemDialog,
} from "@/components/catalog/CatalogConfirmDialogs";
import {
  catalogActionsId,
  catalogHandleId,
} from "@/components/catalog/CatalogTable";
import { PackageFormSheet } from "@/components/catalog/PackageFormSheet";
import {
  PACKAGE_ID_PREFIX,
  PackageTable,
} from "@/components/catalog/PackageTable";
import { useCatalogReorder } from "@/hooks/useCatalogReorder";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { isApiError } from "@/lib/api-error";
import {
  useArchivePackageMutation,
  useDeletePackageMutation,
  useListPackagesQuery,
  useOrderPackagesMutation,
  useUnarchivePackageMutation,
} from "@/store/api/catalogApi";
import type { ServicePackageItem } from "@/types";

const handleId = (id: string) => catalogHandleId(PACKAGE_ID_PREFIX, id);
const actionsId = (id: string) => catalogActionsId(PACKAGE_ID_PREFIX, id);

export function PackagesManagement() {
  const active = useListPackagesQuery();
  const [archivedOpen, setArchivedOpen] = useState(false);
  const archived = useListPackagesQuery(
    { archived: true },
    { skip: !archivedOpen },
  );
  const [orderPackages] = useOrderPackagesMutation();
  const [archivePackage] = useArchivePackageMutation();
  const [unarchivePackage] = useUnarchivePackageMutation();
  const [deletePackage] = useDeletePackageMutation();
  const [unarchiving, setUnarchiving] = useState(false);

  const formSheet = useExitableDialog<{ item: ServicePackageItem | null }>();
  const archiveDialog = useExitableDialog<ServicePackageItem>();
  const deleteDialog = useExitableDialog<ServicePackageItem>();
  const { hide: hideForm } = formSheet;
  const { hide: hideArchive } = archiveDialog;
  const { hide: hideDelete } = deleteDialog;

  useEffect(
    () => () => {
      hideForm();
      hideArchive();
      hideDelete();
    },
    [hideForm, hideArchive, hideDelete],
  );

  const cached = useMemo(() => active.currentData?.items ?? [], [active.currentData]);
  const save = useCallback(
    (ids: string[]) => orderPackages(ids).unwrap(),
    [orderPackages],
  );
  const reorder = useCatalogReorder({
    cached,
    isFetching: active.isFetching,
    save,
    handleId,
    actionsId,
  });

  async function unarchive(item: ServicePackageItem) {
    if (unarchiving) return;
    setUnarchiving(true);
    try {
      await unarchivePackage(item.id).unwrap();
      toast.success(`${item.name} unarchived`);
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    } finally {
      setUnarchiving(false);
    }
  }

  async function reload(id: string) {
    const result = await active.refetch();
    const fresh = result.data?.items.find((p) => p.id === id);
    if (fresh) formSheet.show({ item: fresh });
    else {
      toast.error("This package no longer exists.");
      formSheet.hide();
    }
  }

  const state = (query: typeof active): CatalogListState<ServicePackageItem> => ({
    currentData: query.currentData,
    isLoading: query.isLoading,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: () => void query.refetch(),
  });

  return (
    <>
      <CatalogListView<ServicePackageItem>
        plural="packages"
        hint="Bundles of services with their own default price. Staff can change the price on a deal. Not included services show as 'not included' when packages are compared on a quotation."
        emptyText="No packages yet. A package bundles services at one price."
        addLabel="Add package"
        announcement={reorder.announcement}
        active={state(active)}
        items={reorder.items}
        archived={state(archived)}
        archivedOpen={archivedOpen}
        onArchivedOpenChange={setArchivedOpen}
        onAdd={() => formSheet.show({ item: null })}
        renderTable={(items, isArchived) => (
          <PackageTable
            items={items}
            archived={isArchived}
            busy={reorder.busy || unarchiving}
            reorderDisabled={reorder.reorderDisabled}
            onEdit={(item) => formSheet.show({ item })}
            onMove={reorder.onMove}
            onReorder={reorder.onReorder}
            onArchive={(item) => archiveDialog.show(item)}
            onUnarchive={(item) => void unarchive(item)}
            onDelete={(item) => deleteDialog.show(item)}
          />
        )}
      />
      <PackageFormSheet
        open={formSheet.open}
        session={formSheet.session}
        item={formSheet.value?.item ?? null}
        onClose={formSheet.hide}
        onExited={formSheet.clear}
        onReload={reload}
      />
      <ArchiveCatalogItemDialog
        open={archiveDialog.open}
        session={archiveDialog.session}
        item={archiveDialog.value}
        noun="package"
        onConfirm={(item) => archivePackage(item.id).unwrap()}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
      <DeleteCatalogItemDialog
        open={deleteDialog.open}
        session={deleteDialog.session}
        item={deleteDialog.value}
        noun="package"
        onConfirm={(item) => deletePackage(item.id).unwrap()}
        onClose={deleteDialog.hide}
        onExited={deleteDialog.clear}
      />
    </>
  );
}
