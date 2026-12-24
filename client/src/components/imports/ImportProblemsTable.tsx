import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { IMPORT_ERRORS_MAX } from "@/lib/imports";
import type { ImportRowError } from "@/types";

/**
 * The rows that have a problem or were skipped as duplicates: row number, column and a plain
 * message (the server never sends a cell value). Dense, scrolls inside its own pane.
 */
export function ImportProblemsTable({
  errors,
  truncated,
  caption,
}: {
  errors: ImportRowError[];
  truncated: boolean;
  caption: string;
}) {
  if (errors.length === 0) {
    return (
      <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">
        No problems found.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-xl bg-muted/40">
        <Table>
          <caption className="sr-only">{caption}</caption>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="w-16 text-end">Row</TableHead>
              <TableHead>Column</TableHead>
              <TableHead>Problem</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {errors.map((e, i) => (
              <TableRow key={`${e.row}-${i}`} className="border-border/60">
                <TableCell className="py-2 text-end align-top tabular-nums">
                  {e.row}
                </TableCell>
                <TableCell className="py-2 align-top wrap-anywhere">
                  {e.column ?? <span className="text-muted-foreground">Whole row</span>}
                </TableCell>
                <TableCell className="py-2 align-top whitespace-normal">
                  <span className="flex flex-wrap items-center gap-2">
                    {e.kind === "DUPLICATE" ? (
                      <Badge variant="secondary">Duplicate</Badge>
                    ) : null}
                    <span className="min-w-0 wrap-anywhere">{e.message}</span>
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {truncated ? (
        <p className="text-xs text-muted-foreground">
          Showing the first {IMPORT_ERRORS_MAX}. Fix these and check the file again to see the rest.
        </p>
      ) : null}
    </div>
  );
}
