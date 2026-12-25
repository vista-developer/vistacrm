"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Facebook01Icon,
  InstagramIcon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { ListPagination } from "@/components/common/ListPagination";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { MetaEventStatusBadge } from "@/components/integrations/MetaEventStatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { isApiError } from "@/lib/api-error";
import {
  eventDetail,
  isMetaEventStatus,
  META_EVENT_STATUS_CHOICES,
  META_EVENT_STATUS_LABEL,
  platformLabel,
} from "@/lib/integrations";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
} from "@/lib/list-params";
import { fullDateTime, relativeTime } from "@/lib/relative-time";
import {
  useListMetaEventsQuery,
  useRetryMetaEventMutation,
} from "@/store/api/metaLeadsApi";
import type { MetaEventItem, MetaPageItem } from "@/types";

const PAGE_SIZE = 25;

function PlatformCell({ platform }: { platform: MetaEventItem["platform"] }) {
  if (!platform) return <span className="text-muted-foreground">Not known</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <HugeiconsIcon
        icon={platform === "ig" ? InstagramIcon : Facebook01Icon}
        strokeWidth={2}
        aria-hidden
        className="size-4 text-muted-foreground"
      />
      {platformLabel(platform)}
    </span>
  );
}

/**
 * Every lead received from Meta and what became of it, newest first, with Retry for the ones that
 * failed or were skipped because a switch was off. Result and Form filters and the page live in
 * the URL (`status`, `form`, `page`).
 */
export function MetaEventsSection({
  pages,
  canConfigure,
}: {
  pages: MetaPageItem[];
  canConfigure: boolean;
}) {
  const timeZone = useCompanyTimeZone();
  const { searchParams, latestParams, setParams, clear } = useUrlQuery();
  const [retry, { isLoading: retrying, originalArgs }] =
    useRetryMetaEventMutation();

  const status = parseListParam(searchParams.get("status"), isMetaEventStatus);
  const statusNow = parseListParam(latestParams.get("status"), isMetaEventStatus);
  const form = parseListParam(searchParams.get("form"), isUuid);
  const formNow = parseListParam(latestParams.get("form"), isUuid);
  const page = parsePage(searchParams.get("page"));

  const { data, isLoading, isError, isFetching, refetch } = useListMetaEventsQuery({
    page,
    limit: PAGE_SIZE,
    statuses: joinListParam(status),
    formIds: joinListParam(form),
  });

  const formOptions = pages.flatMap((p) =>
    p.forms.map((f) => ({ value: f.id, label: f.name })),
  );
  const formName = (id: string) =>
    formOptions.find((o) => o.value === id)?.label ?? "Selected form";
  const fields = {
    status: listFieldHandlers(setParams, "status", { accept: isMetaEventStatus }),
    form: listFieldHandlers(setParams, "form", { accept: isUuid }),
  };
  const filtered = status.length > 0 || form.length > 0;

  async function onRetry(event: MetaEventItem) {
    try {
      await retry(event.id).unwrap();
      toast.success("Trying again");
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Could not try again. Try again later.",
      );
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48 max-sm:w-full">
          <MultiFilterSelect
            label="Result"
            allLabel="Any result"
            options={META_EVENT_STATUS_CHOICES}
            selected={statusNow}
            nameOf={(v) =>
              isMetaEventStatus(v) ? META_EVENT_STATUS_LABEL[v] : v
            }
            onToggle={fields.status.onToggle}
            onClear={fields.status.onClear}
          />
        </div>
        {formOptions.length > 0 ? (
          <div className="w-56 max-sm:w-full">
            <MultiFilterSelect
              label="Form"
              allLabel="All forms"
              options={formOptions}
              selected={formNow}
              nameOf={formName}
              onToggle={fields.form.onToggle}
              onClear={fields.form.onClear}
            />
          </div>
        ) : null}
      </div>

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading received leads"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : isError && !data ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Received leads could not be loaded</AlertTitle>
            <AlertDescription>Something went wrong. Try again.</AlertDescription>
          </Alert>
          <div>
            <Button
              variant="secondary"
              className="max-md:h-11"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </div>
        </div>
      ) : data && data.items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
          <p className="text-sm text-muted-foreground">
            {filtered
              ? "No leads match these filters."
              : "No leads received yet. When someone fills a switched-on form, it shows here."}
          </p>
          {filtered ? (
            <Button variant="secondary" className="max-md:h-11" onClick={clear}>
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : data ? (
        <>
          {isError ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center gap-3">
                The list could not be refreshed. What you see may be out of date.
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="max-md:h-11"
                  disabled={isFetching}
                  onClick={() => void refetch()}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <div
            role="region"
            tabIndex={0}
            aria-label="Leads received from Meta"
            className="overflow-x-auto rounded-xl bg-muted/40 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Table>
              <TableHeader>
                <TableRow className="border-border/60 hover:bg-transparent">
                  <TableHead className="ps-4">Received</TableHead>
                  <TableHead>Form</TableHead>
                  <TableHead>Platform</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Lead</TableHead>
                  <TableHead>Details</TableHead>
                  <TableHead className="pe-4 text-end">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((event) => (
                  <TableRow
                    key={event.id}
                    className="h-12 border-border/60 hover:bg-muted"
                  >
                    <TableCell className="ps-4 whitespace-nowrap">
                      <time
                        dateTime={event.receivedAt}
                        title={fullDateTime(event.receivedAt, timeZone)}
                      >
                        {relativeTime(event.receivedAt)}
                      </time>
                    </TableCell>
                    <TableCell>
                      <span
                        title={event.form?.name}
                        className="block max-w-48 truncate"
                      >
                        {event.form?.name ?? (
                          <span className="text-muted-foreground">
                            Removed form
                          </span>
                        )}
                      </span>
                      {event.pageName ? (
                        <span
                          title={event.pageName}
                          className="block max-w-48 truncate text-xs text-muted-foreground"
                        >
                          {event.pageName}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <PlatformCell platform={event.platform} />
                    </TableCell>
                    <TableCell>
                      <MetaEventStatusBadge
                        status={event.status}
                        isTest={event.isTest}
                      />
                    </TableCell>
                    <TableCell>
                      {event.lead ? (
                        <Link
                          href={`/leads/${event.lead.id}`}
                          title={event.lead.name}
                          className="block max-w-48 truncate underline-offset-4 hover:underline"
                        >
                          {event.lead.name}
                        </Link>
                      ) : event.leadHidden ? (
                        <span className="text-muted-foreground">Hidden</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-72 whitespace-normal text-muted-foreground">
                      {eventDetail(event)}
                    </TableCell>
                    <TableCell className="pe-4 text-end">
                      {event.canRetry && canConfigure ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="max-md:h-11"
                          disabled={retrying}
                          aria-label={`Retry the lead received ${relativeTime(event.receivedAt)}`}
                          onClick={() => void onRetry(event)}
                        >
                          {retrying && originalArgs === event.id ? (
                            <HugeiconsIcon
                              icon={Loading03Icon}
                              strokeWidth={2}
                              data-icon="inline-start"
                              aria-hidden
                              className="motion-safe:animate-spin"
                            />
                          ) : null}
                          Retry
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ListPagination
            page={data.page}
            limit={data.limit}
            total={data.total}
            isFetching={isFetching}
            onPageChange={(next) =>
              setParams({ page: next > 1 ? String(next) : null })
            }
          />
        </>
      ) : null}
    </div>
  );
}
