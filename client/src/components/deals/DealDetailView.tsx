"use client";

import { Activity, useEffect, useRef, useState } from "react";
import { BackButton } from "@/components/common/BackButton";
import { RecordHistory } from "@/components/common/RecordHistory";
import { ArchiveDealDialog } from "@/components/deals/ArchiveDealDialog";
import { DealFormSheet } from "@/components/deals/DealFormSheet";
import { DealHeader } from "@/components/deals/DealHeader";
import { DealOverview } from "@/components/deals/DealOverview";
import { LoseDealDialog } from "@/components/deals/LoseDealDialog";
import { ConvertedLeadRecords } from "@/components/leads/ConvertedLeadRecords";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useMoveDealStage } from "@/hooks/useMoveDealStage";
import { usePermission } from "@/hooks/usePermission";
import { useUnarchiveDeal } from "@/hooks/useUnarchiveDeal";
import { isApiError } from "@/lib/api-error";
import { useListReturnUrl } from "@/lib/list-return";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { useGetDealQuery } from "@/store/api/dealsApi";
import { useListLeadConversionsQuery } from "@/store/api/leadConversionApi";
import { useListStageOptionsQuery } from "@/store/api/pipelinesApi";
import type { DealDetail, StageRef } from "@/types";

type Tab = "overview" | "activity" | "lead-records";

export function DealDetailView({ id }: { id: string }) {
  const back = useListReturnUrl("/deals");
  const [tab, setTab] = useState<Tab>("overview");
  const canViewLeads = usePermission("LEADS", "view");
  const {
    currentData: deal,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetDealQuery(id);
  const missing =
    isApiError(error) && (error.status === 404 || error.status === 400);
  // Only a deal that came from a lead the reader can see has this tab.
  const { currentData: conversions } = useListLeadConversionsQuery(
    { entity: "DEALS", id, page: 1 },
    { skip: !canViewLeads },
  );
  const hasLeadRecords = canViewLeads && Boolean(conversions?.total);
  // The tab can vanish (access changed); never stay on an empty one.
  const shownTab: Tab = tab === "lead-records" && !hasLeadRecords ? "overview" : tab;

  return (
    <Tabs
      value={shownTab}
      onValueChange={(value) =>
        setTab(
          value === "activity"
            ? "activity"
            : value === "lead-records"
              ? "lead-records"
              : "overview",
        )
      }
      className="min-w-0 gap-3"
    >
      <div className="flex items-center justify-between gap-3">
        <BackButton href={back} label="Deals" />
        {deal && !missing ? (
          <TabsList aria-label="Deal details">
            <TabsTrigger value="overview" className="px-3">
              Overview
            </TabsTrigger>
            <TabsTrigger value="activity" className="px-3">
              Activity
            </TabsTrigger>
            {hasLeadRecords ? (
              <TabsTrigger value="lead-records" className="px-3">
                Lead records
              </TabsTrigger>
            ) : null}
          </TabsList>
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
              <DealWorkspace key={deal.id} deal={deal} />
            </Activity>
          </TabsContent>
          <TabsContent value="activity" className="min-w-0">
            <ContentSurface>
              <RecordHistory key={deal.id} id={deal.id} entity="DEALS" />
            </ContentSurface>
          </TabsContent>
          {hasLeadRecords ? (
            <TabsContent value="lead-records" className="min-w-0">
              <ContentSurface>
                <ConvertedLeadRecords id={deal.id} entity="DEALS" />
              </ContentSurface>
            </TabsContent>
          ) : null}
        </>
      )}
    </Tabs>
  );
}

function DealWorkspace({ deal }: { deal: DealDetail }) {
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
      <DealOverview deal={deal} />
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
