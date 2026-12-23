"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { RoleCreateDialog } from "@/components/roles/RoleCreateDialog";
import { RoleEditor } from "@/components/roles/RoleEditor";
import { RoleList } from "@/components/roles/RoleList";
import { UnsavedChangesDialog } from "@/components/roles/UnsavedChangesDialog";
import { useListRolesQuery } from "@/store/api/rolesApi";

export function RolesManagement() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get("role");

  const { data, isLoading, isError, isFetching, refetch } = useListRolesQuery({
    limit: 100,
  });

  const [dirty, setDirty] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [missing, setMissing] = useState(false);

  const navigateTo = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (id) params.set("role", id);
      else params.delete("role");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams],
  );

  function select(id: string) {
    if (id === selectedId) return;
    setMissing(false);
    if (dirty) setPendingId(id);
    else navigateTo(id);
  }

  const clearSelection = useCallback(() => {
    setMissing(false);
    navigateTo(null);
  }, [navigateTo]);

  const handleMissing = useCallback(() => {
    setMissing(true);
    setDirty(false);
    navigateTo(null);
  }, [navigateTo]);

  const addButton = (
    <Button type="button" size="sm" className="max-md:h-11" onClick={() => setCreateOpen(true)}>
      <HugeiconsIcon
        icon={Add01Icon}
        strokeWidth={2}
        data-icon="inline-start"
      />
      Add role
    </Button>
  );

  return (
    <ContentSurface className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-0 lg:p-0">
      <div className="lg:border-e lg:p-6">
        <RoleList
          roles={data?.items}
          isLoading={isLoading}
          isError={isError}
          isFetching={isFetching}
          onRetry={refetch}
          selectedId={selectedId}
          onSelect={select}
          action={addButton}
        />
      </div>
      <div className="min-w-0 lg:p-6">
        {selectedId ? (
          <RoleEditor
            roleId={selectedId}
            onDirtyChange={setDirty}
            onDeleted={clearSelection}
            onMissing={handleMissing}
          />
        ) : missing ? (
          <Alert role="alert">
            <AlertDescription>This role no longer exists.</AlertDescription>
          </Alert>
        ) : (
          <p className="text-sm text-muted-foreground">
            Select a role to view its permissions.
          </p>
        )}
      </div>
      <RoleCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        roles={data?.items ?? []}
        onCreated={select}
      />
      <UnsavedChangesDialog
        open={pendingId !== null}
        onKeepEditing={() => setPendingId(null)}
        onDiscard={() => {
          const id = pendingId;
          setPendingId(null);
          setDirty(false);
          if (id) navigateTo(id);
        }}
      />
    </ContentSurface>
  );
}
