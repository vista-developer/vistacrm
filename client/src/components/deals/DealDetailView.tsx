"use client";

import { Activity, useEffect, useRef, useState } from "react";
import { BackButton } from "@/components/common/BackButton";
import { RecordActivity } from "@/components/activities/RecordActivity";
import { ArchiveDealDialog } from "@/components/deals/ArchiveDealDialog";
import { DealFormSheet } from "@/components/deals/DealFormSheet";
import { DealHeader } from "@/components/deals/DealHeader";
import { DealOverview } from "@/components/deals/DealOverview";
import { LoseDealDialog } from "@/components/deals/LoseDealDialog";
import { DealProformasTab } from "@/components/proformas/DealProformasTab";
import { DealQuotationsTab } from "@/components/quotations/DealQuotationsTab";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useRecordFiles, type RecordFiles } from "@/hooks/useRecordFiles";
import { useMoveDealStage } from "@/hooks/useMoveDealStage";
import { usePermission } from "@/hooks/usePermission";
import { useUnarchiveDeal } from "@/hooks/useUnarchiveDeal";
import { isApiError } from "@/lib/api-error";
import { useListReturnUrl } from "@/lib/list-return";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { useGetDealQuery } from "@/store/api/dealsApi";
import { useListStageOptionsQuery } from "@/store/api/pipelinesApi";
import type { DealDetail, StageRef } from "@/types";

type Tab = "overview" | "quotations" | "proformas" | "activity";

function toTab(value: unknown): Tab {
  return value === "activity" || value === "quotations" || value === "proformas"
    ? value
    : "overview";
}

export function DealDetailView({ id }: { id: string }) {
  const back = useListReturnUrl("/deals");
  const [tab, setTab] = useState<Tab>("overview");
  const canSeeQuotations = usePermission("QUOTATIONS", "view");
  const canSeeProformas = usePermission("PROFORMAS", "view");
  // A reader without access (or a stale tab) falls back to Overview.
  const shownTab: Tab =
    (tab === "quotations" && !canSeeQuotations) ||
    (tab === "proformas" && !canSeeProformas)
      ? "overview"
      : tab;
  const {
    currentData: deal,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetDealQuery(id);
  const missing =
    isApiError(error) && (error.status === 404 || error.status === 400);
  // Owned here, not in the hidden Overview, so queued uploads survive a tab switch.
  const files = useRecordFiles({
    entity: "DEALS",
    id,
    canUpload: deal?.actions.edit ?? false,
  });

  return (
    <Tabs
      value={shownTab}
      onValueChange={(value) => setTab(toTab(value))}
      className="min-w-0 gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton href={back} label="Deals" />
        {deal && !missing ? (
          // Many tabs scroll sideways here on phones, never the page (as on companies).
          <div className="-m-1 max-w-[calc(100%+0.5rem)] overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none]">
            <TabsList className="max-md:group-data-horizontal/tabs:h-11" aria-label="Deal details">
              <TabsTrigger value="overview" className="px-3">
                Overview
              </TabsTrigger>
              {canSeeQuotations ? (
                <TabsTrigger value="quotations" className="px-3">
                  Quotations
                </TabsTrigger>
              ) : null}
              {canSeeProformas ? (
                <TabsTrigger value="proformas" className="px-3">
                  Proformas
                </TabsTrigger>
              ) : null}
              <TabsTrigger value="activity" className="px-3">
                Activity
              </TabsTrigger>
            </TabsList>
          </div>
        ) : null}
      </div>
      {isLoading || (!error && !deal) ? (
        <div
          className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]"
          aria-busy="true"
          aria-label="Loading deal"
        >
          <Skeleton className="h-64 w-full lg:col-span-2" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !deal || missing ? (
        <ContentSurface className="grid justify-items-start gap-3">
          <Alert variant="destructive">
            <AlertTitle>
              {missing ? "Deal not found" : "Deal could not be loaded"}
            </AlertTitle>
            <AlertDescription>
              {missing
                ? "It may have been removed, or you may not have access to it."
                : "Something went wrong. Try again."}
            </AlertDescription>
          </Alert>
          {!missing ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          ) : null}
        </ContentSurface>
      ) : (
        <>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>
                Could not refresh the deal.{" "}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetch()}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <TabsContent value="overview" keepMounted>
            <Activity mode={shownTab === "overview" ? "visible" : "hidden"}>
              <DealWorkspace key={deal.id} deal={deal} files={files} />
            </Activity>
          </TabsContent>
          {canSeeQuotations ? (
            <TabsContent value="quotations" className="min-w-0">
              <ContentSurface>
                <DealQuotationsTab key={deal.id} deal={deal} />
              </ContentSurface>
            </TabsContent>
          ) : null}
          {canSeeProformas ? (
            <TabsContent value="proformas" className="min-w-0">
              <ContentSurface>
                <DealProformasTab key={deal.id} deal={deal} />
              </ContentSurface>
            </TabsContent>
          ) : null}
          <TabsContent value="activity" className="min-w-0">
            <ContentSurface>
              <RecordActivity
                key={deal.id}
                entity="DEALS"
                id={deal.id}
                recordName={deal.title}
              />
            </ContentSurface>
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}

function DealWorkspace({
  deal,
  files,
}: {
  deal: DealDetail;
  files: RecordFiles;
}) {
  const stageOptions = useListStageOptionsQuery();
  const stages = stageOptions.data ?? [];
  const moveStage = useMoveDealStage();
  const { unarchive, isLoading: unarchiving } = useUnarchiveDeal();
  const [stageBusy, setStageBusy] = useState(false);
  const stageLock = useRef(false);
  const edit = useExitableDialog<true>();
  const archive = useExitableDialog<DealDetail>();
  const reassign = useExitableDialog<ReassignSnapshot>();
  const lose = useExitableDialog<{ deal: DealDetail; stage: StageRef }>();
  const { hide: hideEdit } = edit;
  const { hide: hideArchive } = archive;
  const { hide: hideReassign } = reassign;
  const { hide: hideLose } = lose;

  // The page is kept mounted but hidden when another tab or page is shown: close any dialog.
  useEffect(
    () => () => {
      hideEdit();
      hideArchive();
      hideReassign();
      hideLose();
    },
    [hideEdit, hideArchive, hideReassign, hideLose],
  );

  const lostStage = stages.find((s) => s.type === "LOST") ?? null;

  async function changeStage(stage: StageRef) {
    if (stageLock.current || stage.id === deal.stage.id) return;
    if (stage.type === "WON") return;
    if (stage.type === "LOST") {
      lose.show({ deal, stage });
      return;
    }
    stageLock.current = true;
    setStageBusy(true);
    try {
      await moveStage(deal, { stageId: stage.id }, stage);
    } finally {
      stageLock.current = false;
      setStageBusy(false);
    }
  }

  return (
    <div className="relative flex min-w-0 flex-col gap-4">
      {stageOptions.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            Stages could not be loaded.{" "}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={stageOptions.isFetching}
              onClick={() => void stageOptions.refetch()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <DealHeader
        deal={deal}
        stages={stages}
        stageBusy={stageBusy}
        unarchiving={unarchiving}
        onEdit={() => edit.show(true)}
        onReassign={() =>
          reassign.show(
            ownerSnapshot("DEALS", [
              { id: deal.id, name: deal.title, owner: deal.owner },
            ]),
          )
        }
        onArchive={() => archive.show(deal)}
        onUnarchive={() => void unarchive(deal)}
        onChangeStage={(stage) => void changeStage(stage)}
        onLose={() => {
          if (lostStage) lose.show({ deal, stage: lostStage });
        }}
      />
      <DealOverview deal={deal} files={files} />
      <DealFormSheet
        open={edit.open}
        session={edit.session}
        openedAt={edit.openedAt}
        dealId={deal.id}
        onClose={edit.hide}
        onExited={edit.clear}
      />
      <ArchiveDealDialog
        open={archive.open}
        deal={archive.value}
        onClose={archive.hide}
        onExited={archive.clear}
      />
      <ReassignDialog dialog={reassign} />
      <LoseDealDialog
        open={lose.open}
        session={lose.session}
        deal={lose.value?.deal ?? null}
        lostStage={lose.value?.stage ?? null}
        onClose={lose.hide}
        onExited={lose.clear}
      />
    </div>
  );
}
