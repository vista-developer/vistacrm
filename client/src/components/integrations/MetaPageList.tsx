"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Loading03Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { MetaFormRow } from "@/components/integrations/MetaFormRow";
import { MetaFormSettingsDialog } from "@/components/integrations/MetaFormSettingsDialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { isApiError } from "@/lib/api-error";
import { relativeTime, fullDateTime } from "@/lib/relative-time";
import {
  useRefreshMetaFormsMutation,
  useUpdateMetaFormMutation,
  useUpdateMetaPageMutation,
} from "@/store/api/metaLeadsApi";
import type { MetaFormItem, MetaPageItem } from "@/types";

const EMPTY_PAGES =
  "No Pages found. The Facebook account you connected does not manage any Page, or the Page was not chosen when you signed in. Reconnect and choose the Page.";

function failure(err: unknown, fallback: string): string {
  return isApiError(err) ? err.message : fallback;
}

/**
 * The Pages the connected Facebook account manages, each with a "Receive leads" switch; a
 * switched-on Page lists its forms. One settings dialog serves every form.
 */
export function MetaPageList({
  pages,
  connected,
  canConfigure,
}: {
  pages: MetaPageItem[];
  /** The connection is working: Pages and forms can be switched on. */
  connected: boolean;
  canConfigure: boolean;
}) {
  const [updatePage] = useUpdateMetaPageMutation();
  const [refreshForms] = useRefreshMetaFormsMutation();
  const [updateForm] = useUpdateMetaFormMutation();
  const [busyId, setBusyId] = useState<string | null>(null);
  const dialog = useExitableDialog<{
    form: MetaFormItem;
    pageId: string;
    enableOnOpen: boolean;
  }>();

  async function run(id: string, action: () => Promise<unknown>, message: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      await action();
    } catch (err) {
      toast.error(failure(err, message));
    } finally {
      setBusyId(null);
    }
  }

  if (pages.length === 0) {
    return (
      <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">
        {EMPTY_PAGES}
      </p>
    );
  }

  function toggleForm(page: MetaPageItem, form: MetaFormItem, next: boolean) {
    const needsSettings =
      next &&
      (!form.holdingOwner ||
        form.problems.includes("HOLDING_PERSON_CANNOT_OWN") ||
        form.fieldMap.length === 0);
    if (needsSettings) {
      dialog.show({ form, pageId: page.id, enableOnOpen: true });
      return;
    }
    void run(
      form.id,
      () =>
        updateForm({
          id: form.id,
          body: {
            enabled: next,
            sourceId: form.source?.id ?? null,
            holdingOwnerId: form.holdingOwner?.id ?? null,
            fieldMap: form.fieldMap,
          },
        }).unwrap(),
      "The form could not be changed. Try again.",
    );
  }

  return (
    <>
      <ul className="divide-y divide-border/60 rounded-xl bg-muted/40 px-4">
        {pages.map((page) => (
          <li key={page.id} className="py-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">{page.name}</p>
                {page.businessName ? (
                  <p className="text-sm text-muted-foreground wrap-anywhere">
                    {page.businessName}
                  </p>
                ) : null}
                {!page.available ? (
                  <p className="text-sm text-muted-foreground">
                    Not available to this Facebook account
                  </p>
                ) : null}
                {page.subscribeError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {page.subscribeError}
                  </p>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor={`page-${page.id}`}
                  className="text-sm text-muted-foreground"
                >
                  Receive leads
                </label>
                {busyId === page.id ? (
                  <HugeiconsIcon
                    icon={Loading03Icon}
                    strokeWidth={2}
                    aria-hidden
                    className="size-4 motion-safe:animate-spin"
                  />
                ) : null}
                <Switch
                  id={`page-${page.id}`}
                  checked={page.selected}
                  aria-label={`Receive leads from ${page.name}`}
                  disabled={
                    !canConfigure ||
                    busyId !== null ||
                    (!page.selected && (!connected || !page.available))
                  }
                  onCheckedChange={(next) =>
                    void run(
                      page.id,
                      () =>
                        updatePage({ id: page.id, selected: next }).unwrap(),
                      "The Page could not be changed. Try again.",
                    )
                  }
                />
              </div>
            </div>

            {page.selected ? (
              <div className="mt-3 grid gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-medium">Forms</h4>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs text-muted-foreground">
                      {page.formsRefreshedAt ? (
                        <>
                          Forms checked{" "}
                          <time
                            dateTime={page.formsRefreshedAt}
                            title={fullDateTime(page.formsRefreshedAt)}
                          >
                            {relativeTime(page.formsRefreshedAt)}
                          </time>
                        </>
                      ) : (
                        "Forms not checked yet"
                      )}
                    </span>
                    {canConfigure ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="max-md:h-11"
                        disabled={busyId !== null || !connected}
                        onClick={() =>
                          void run(
                            `refresh-${page.id}`,
                            () => refreshForms(page.id).unwrap(),
                            "Forms could not be refreshed. Try again.",
                          )
                        }
                      >
                        <HugeiconsIcon
                          icon={
                            busyId === `refresh-${page.id}`
                              ? Loading03Icon
                              : RefreshIcon
                          }
                          strokeWidth={2}
                          data-icon="inline-start"
                          aria-hidden
                          className={
                            busyId === `refresh-${page.id}`
                              ? "motion-safe:animate-spin"
                              : undefined
                          }
                        />
                        Refresh forms
                      </Button>
                    ) : null}
                  </div>
                </div>
                {page.forms.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No lead forms found on this Page. Create one in Meta Ads
                    Manager, then refresh the forms.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/60">
                    {page.forms.map((form) => (
                      <MetaFormRow
                        key={form.id}
                        form={form}
                        canConfigure={canConfigure}
                        busy={busyId !== null || !connected}
                        onToggle={(f, next) => toggleForm(page, f, next)}
                        onOpenSettings={(f) =>
                          dialog.show({
                            form: f,
                            pageId: page.id,
                            enableOnOpen: false,
                          })
                        }
                      />
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      <MetaFormSettingsDialog
        key={dialog.session}
        form={dialog.value?.form ?? null}
        pageId={dialog.value?.pageId ?? null}
        enableOnOpen={dialog.value?.enableOnOpen ?? false}
        open={dialog.open}
        onOpenChange={(next) => (next ? undefined : dialog.hide())}
        onExited={dialog.clear}
      />
    </>
  );
}
