"use client";

import { useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Download04Icon } from "@hugeicons/core-free-icons";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ExportDialog } from "@/components/common/ExportDialog";
import { Button } from "@/components/ui/button";
import type { ExportListConfig } from "@/lib/export";
import { periodText } from "@/lib/reports";
import { reportsApi } from "@/store/api/reportsApi";
import type { ReportExportTab, ReportTableCountArgs } from "@/types";

/** What a report page asks its own query with: the period and the people it is narrowed to. */
export type ReportExportArgs = Omit<ReportTableCountArgs, "tab" | "table">;

/** The report page has no list query to copy: the period and people come from `args`. */
const noParams = new URLSearchParams();

/** A report table has no filter fields: its period and people are fixed, shown as plain lines. */
function NoFields() {
  return null;
}

function countLine(label: string, ids: string | undefined, noun: [string, string]) {
  if (!ids) return null;
  const n = ids.split(",").filter(Boolean).length;
  return `${label}: ${n} ${n === 1 ? noun[0] : noun[1]} chosen`;
}

/**
 * The download icon on one report table: opens the export dialog for that table, with the page's
 * period and people shown read-only. Shown only with the Reports Export right.
 */
export function ReportTableDownload({
  tab,
  table,
  title,
  args,
}: {
  tab: ReportExportTab;
  /** The server's table key, for example "top-clients". */
  table: string;
  /** The table's own title, "Top clients". */
  title: string;
  /** The period and people the report page is showing. */
  args: ReportExportArgs;
}) {
  const [open, setOpen] = useState(false);
  const argsKey = JSON.stringify(args);
  const config = useMemo<
    ExportListConfig<ReportTableCountArgs, ReportTableCountArgs>
  >(() => {
    const full: ReportTableCountArgs = { ...args, tab, table };
    return {
      title: `Export ${title.toLowerCase()}`,
      stem: `report-${tab}-${table}`,
      module: "REPORTS",
      selectable: false,
      fixed: true,
      readFilters: () => full,
      toApiParams: (filters) => filters,
      FilterFields: NoFields,
      countEndpoint: reportsApi.endpoints.exportReportTableCount,
      downloadEndpoint: reportsApi.endpoints.exportReportTable,
    };
    // `args` is a fresh object each render; its content is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [argsKey, tab, table, title]);

  const lines = [
    `Period: ${periodText({ from: args.from, to: args.to })}`,
    countLine("Staff", args.ownerIds, ["person", "people"]),
    countLine("Lead sources", args.sourceIds, ["source", "sources"]),
    countLine("Who does it", args.assigneeIds, ["person", "people"]),
    countLine("Services", args.serviceIds, ["service", "services"]),
  ].filter((line): line is string => line !== null);

  return (
    <PermissionGate module="REPORTS" action="export">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="max-md:size-11"
        aria-label={`Export ${title}`}
        onClick={() => setOpen(true)}
      >
        <HugeiconsIcon icon={Download04Icon} strokeWidth={2} aria-hidden />
      </Button>
      <ExportDialog
        config={config}
        open={open}
        onOpenChange={setOpen}
        pageParams={noParams}
        summary={lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      />
    </PermissionGate>
  );
}
