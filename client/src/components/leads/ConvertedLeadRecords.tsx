"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ListPagination } from "@/components/common/ListPagination";
import { OptionSelect } from "@/components/common/OptionSelect";
import { LeadFiles } from "@/components/leads/LeadFiles";
import { LeadNotes } from "@/components/leads/LeadNotes";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLeadFiles } from "@/hooks/useLeadFiles";
import { usePermission } from "@/hooks/usePermission";
import {
  useListLeadConversionsQuery,
  type ConversionTarget,
} from "@/store/api/leadConversionApi";

function SourceRecords({ leadId }: { leadId: string }) {
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const canReadNotes = usePermission("ACTIVITIES", "view");
  const files = useLeadFiles(leadId, false);
  return (
    <div className="grid min-w-0 gap-4">
      {canReadNotes && (
        <LeadNotes
          leadId={leadId}
          addNote={false}
          noteRef={notesRef}
          embedded
        />
      )}
      <LeadFiles leadId={leadId} files={files} embedded />
    </div>
  );
}

export function ConvertedLeadRecords({ id, entity }: ConversionTarget) {
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState("");
  const {
    currentData: data,
    isError,
    isFetching,
    refetch,
  } = useListLeadConversionsQuery({ id, entity, page });
  if (isError)
    return (
      <div className="grid justify-items-start gap-2">
        <Alert variant="destructive">
          <AlertDescription>
            Could not load the converted leads.
          </AlertDescription>
        </Alert>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
        >
          Retry
        </Button>
      </div>
    );
  if (!data)
    return (
      <Skeleton className="h-16 w-full" aria-label="Loading lead records" />
    );
  const lead =
    data.items.find((option) => option.id === selectedId) ?? data.items[0];
  return (
    <div className="grid min-w-0 gap-5">
      {lead ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {data.items.length > 1 ? (
              <OptionSelect
                aria-label="Converted lead"
                className="min-w-40 flex-1"
                value={lead.id}
                options={data.items.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                onChange={setSelectedId}
              />
            ) : (
              <h3 className="font-semibold wrap-anywhere">{lead.name}</h3>
            )}
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<Link href={`/leads/${lead.id}`} />}
            >
              Open lead
            </Button>
          </div>
          <SourceRecords key={lead.id} leadId={lead.id} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          No converted leads are visible.
        </p>
      )}
      {data.total > data.limit && (
        <ListPagination
          page={page}
          total={data.total}
          limit={data.limit}
          isFetching={isFetching}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
