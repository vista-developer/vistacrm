"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ImportStatusBadge } from "@/components/imports/ImportStatusBadge";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { FORMAT_LABEL, entityInfo } from "@/lib/imports";
import { fullDateTime, relativeTime } from "@/lib/relative-time";
import type { ImportJobListItem } from "@/types";

/** Dense list of imports. The When cell is the keyboard way in; the whole row opens it too. */
export function ImportJobTable({
  jobs,
  onOpen,
}: {
  jobs: ImportJobListItem[];
  onOpen: (job: ImportJobListItem) => void;
}) {
  const timeZone = useCompanyTimeZone();
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Imports table"
      className="overflow-x-auto rounded-xl bg-muted/40 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            <TableHead className="ps-4">When</TableHead>
            <TableHead>What</TableHead>
            <TableHead>File</TableHead>
            <TableHead>By</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-end">Added</TableHead>
            <TableHead className="text-end">Skipped</TableHead>
            <TableHead className="pe-4 text-end">Failed</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {jobs.map((job) => (
            <TableRow
              key={job.id}
              className="h-12 cursor-pointer border-border/60 hover:bg-muted"
              onClick={() => onOpen(job)}
            >
              <TableCell className="ps-4 whitespace-nowrap">
                <button
                  type="button"
                  className="rounded-sm text-start underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
                  title={fullDateTime(job.createdAt, timeZone)}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpen(job);
                  }}
                >
                  {relativeTime(job.createdAt)}
                  <span className="sr-only">, open this import</span>
                </button>
              </TableCell>
              <TableCell>{entityInfo(job.entity).label}</TableCell>
              <TableCell>
                <span title={job.fileName} className="block max-w-56 truncate">
                  {job.fileName}
                </span>
                <span className="text-xs text-muted-foreground">
                  {FORMAT_LABEL[job.format]}
                </span>
              </TableCell>
              <TableCell>
                <span title={job.createdBy.name} className="block max-w-40 truncate">
                  {job.createdBy.name}
                  {job.createdBy.active ? null : (
                    <span className="text-muted-foreground"> (inactive)</span>
                  )}
                </span>
              </TableCell>
              <TableCell>
                <ImportStatusBadge status={job.status} />
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {job.insertedCount.toLocaleString("en")}
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {job.skippedCount.toLocaleString("en")}
              </TableCell>
              <TableCell className="pe-4 text-end tabular-nums">
                {job.failedCount.toLocaleString("en")}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
