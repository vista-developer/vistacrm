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
import { ServiceFormDialog } from "@/components/catalog/ServiceFormDialog";
import { SERVICE_ID_PREFIX, ServiceTable } from "@/components/catalog/ServiceTable";
import { useCatalogReorder } from "@/hooks/useCatalogReorder";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { isApiError } from "@/lib/api-error";
import {
  useArchiveServiceMutation,
  useDeleteServiceMutation,
  useListServicesQuery,
  useOrderServicesMutation,
  useUnarchiveServiceMutation,
} from "@/store/api/catalogApi";
import type { ServiceItem } from "@/types";

const handleId = (id: string) => catalogHandleId(SERVICE_ID_PREFIX, id);
const actionsId = (id: string) => catalogActionsId(SERVICE_ID_PREFIX, id);

export function ServicesManagement() {
  const active = useListServicesQuery();
  const [archivedOpen, setArchivedOpen] = useState(false);
  const archived = useListServicesQuery(
    { archived: true },
    { skip: !archivedOpen },
  );
  const [orderServices] = useOrderServicesMutation();
  const [archiveService] = useArchiveServiceMutation();
  const [unarchiveService] = useUnarchiveServiceMutation();
  const [deleteService] = useDeleteServiceMutation();
  const [unarchiving, setUnarchiving] = useState(false);

  const formDialog = useExitableDialog<{ service: ServiceItem | null }>();
  const archiveDialog = useExitableDialog<ServiceItem>();
  const deleteDialog = useExitableDialog<ServiceItem>();
  const { hide: hideForm } = formDialog;
  const { hide: hideArchive } = archiveDialog;
  const { hide: hideDelete } = deleteDialog;

  // The page can stay mounted but hidden; close any dialog when it is hidden.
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
    (ids: string[]) => orderServices(ids).unwrap(),
    [orderServices],
  );
  const reorder = useCatalogReorder({
    cached,
    isFetching: active.isFetching,
    save,
    handleId,
    actionsId,
  });

  async function unarchive(service: ServiceItem) {
    if (unarchiving) return;
    setUnarchiving(true);
    try {
      await unarchiveService(service.id).unwrap();
      toast.success(`${service.name} unarchived`);
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    } finally {
      setUnarchiving(false);
    }
  }

  // After "just changed": fetch the saved version and open the dialog on it.
  async function reload(id: string) {
    const result = await active.refetch();
    const fresh = result.data?.items.find((s) => s.id === id);
    if (fresh) formDialog.show({ service: fresh });
    else {
      toast.error("This service no longer exists.");
      formDialog.hide();
    }
  }

  const state = (query: typeof active): CatalogListState<ServiceItem> => ({
    currentData: query.currentData,
    isLoading: query.isLoading,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: () => void query.refetch(),
  });

  return (
    <>
      <CatalogListView<ServiceItem>
        plural="services"
        hint="What you sell. Prices are per period, with VAT added or included. Deals and quotations pick from this list."
        emptyText="No services yet. Add the services you sell."
        addLabel="Add service"
        announcement={reorder.announcement}
        active={state(active)}
        items={reorder.items}
        archived={state(archived)}
        archivedOpen={archivedOpen}
        onArchivedOpenChange={setArchivedOpen}
        onAdd={() => formDialog.show({ service: null })}
        renderTable={(items, isArchived) => (
          <ServiceTable
            items={items}
            archived={isArchived}
            busy={reorder.busy || unarchiving}
            reorderDisabled={reorder.reorderDisabled}
            onEdit={(service) => formDialog.show({ service })}
            onMove={reorder.onMove}
            onReorder={reorder.onReorder}
            onArchive={(service) => archiveDialog.show(service)}
            onUnarchive={(service) => void unarchive(service)}
            onDelete={(service) => deleteDialog.show(service)}
          />
        )}
      />
      <ServiceFormDialog
        open={formDialog.open}
        session={formDialog.session}
        service={formDialog.value?.service ?? null}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
        onReload={reload}
      />
      <ArchiveCatalogItemDialog
        open={archiveDialog.open}
        session={archiveDialog.session}
        item={archiveDialog.value}
        noun="service"
        onConfirm={(service) => archiveService(service.id).unwrap()}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
      <DeleteCatalogItemDialog
        open={deleteDialog.open}
        session={deleteDialog.session}
        item={deleteDialog.value}
        noun="service"
        onConfirm={(service) => deleteService(service.id).unwrap()}
        onClose={deleteDialog.hide}
        onExited={deleteDialog.clear}
      />
    </>
  );
}
