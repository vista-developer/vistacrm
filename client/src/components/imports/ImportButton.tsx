"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { FileImportIcon } from "@hugeicons/core-free-icons";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ImportDialog } from "@/components/imports/ImportDialog";
import { useImportJob } from "@/hooks/useImportJob";
import { isFinishedImport } from "@/lib/imports";
import { Button } from "@/components/ui/button";
import { IMPORT_ENTITIES } from "@/lib/imports";
import type { ImportTarget } from "@/types";

/**
 * "Import" in a list toolbar: opens the import dialog. Shown only to readers who hold both the
 * module's Import and Create rights (the API checks both). Icon only below `sm`.
 */
/** Keeps following an import the dialog was closed on, so the list refreshes when it ends. */
function ImportFollower({ id, onDone }: { id: string; onDone: () => void }) {
  const { job } = useImportJob(id, null);
  const finished = job !== null && isFinishedImport(job.status);
  useEffect(() => {
    // The hook has already refreshed the lists by the time the job reads as finished.
    if (finished) onDone();
  }, [finished, onDone]);
  return null;
}

export function ImportButton({ entity }: { entity: ImportTarget }) {
  const [open, setOpen] = useState(false);
  const [following, setFollowing] = useState<string | null>(null);
  const { module } = IMPORT_ENTITIES[entity];
  return (
    <PermissionGate module={module} action="import">
      <PermissionGate module={module} action="create">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11 max-sm:w-11"
          aria-label="Import from a file"
          onClick={() => setOpen(true)}
        >
          <HugeiconsIcon
            icon={FileImportIcon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
          />
          <span className="max-sm:sr-only">Import</span>
        </Button>
        <ImportDialog
          entity={entity}
          open={open}
          onOpenChange={setOpen}
          onLeftRunning={setFollowing}
        />
        {following ? (
          <ImportFollower id={following} onDone={() => setFollowing(null)} />
        ) : null}
      </PermissionGate>
    </PermissionGate>
  );
}
