"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ListPagination } from "@/components/common/ListPagination";
import { DeleteTeamDialog } from "@/components/teams/DeleteTeamDialog";
import { TeamFormDialog } from "@/components/teams/TeamFormDialog";
import { TeamMembersDialog } from "@/components/teams/TeamMembersDialog";
import { TeamTable } from "@/components/teams/TeamTable";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePermission } from "@/hooks/usePermission";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useListTeamsQuery } from "@/store/api/usersApi";
import type { TeamSummary } from "@/types";

const PAGE_SIZE = 50;

type Dialog =
  | { kind: "create" }
  | { kind: "edit"; team: TeamSummary }
  | { kind: "members"; team: TeamSummary }
  | { kind: "delete"; team: TeamSummary };

export function TeamsManagement() {
  const { searchParams, setParams, clear } = useUrlQuery();
  const urlSearch = searchParams.get("q") ?? "";
  const page = parsePage(searchParams.get("page"));
  const canCreate = usePermission("USERS", "create");

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(searchText.trim(), 300);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "team-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // Push the debounced search into the URL.
  useEffect(() => {
    if (debouncedSearch !== searchText.trim()) return;
    if (debouncedSearch !== urlSearch)
      setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const { data, isLoading, isError, isFetching, refetch } = useListTeamsQuery({
    page,
    limit: PAGE_SIZE,
    search: urlSearch || undefined,
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5 sm:max-w-xs">
          <label htmlFor="team-search" className="text-sm font-medium">
            Search
          </label>
          <Input
            id="team-search"
            type="search"
            placeholder="Team name"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>
        <PermissionGate module="USERS" action="create">
          <Button
            type="button"
            className="ms-auto max-md:h-11"
            onClick={() => setDialog({ kind: "create" })}
          >
            <HugeiconsIcon
              icon={Add01Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            Add team
          </Button>
        </PermissionGate>
      </div>

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading teams"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Teams could not be loaded</AlertTitle>
            <AlertDescription>
              Something went wrong. Try again.
            </AlertDescription>
          </Alert>
          <div>
            <Button
              variant="secondary"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          </div>
        </div>
      ) : data && data.items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
          <p className="text-sm text-muted-foreground">
            {urlSearch ? "No teams match this search." : "No teams yet."}
          </p>
          {urlSearch ? (
            <Button
              variant="secondary"
              onClick={() => {
                setSearchText("");
                clear();
              }}
            >
              Clear search
            </Button>
          ) : canCreate ? (
            <Button onClick={() => setDialog({ kind: "create" })}>
              <HugeiconsIcon
                icon={Add01Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Add team
            </Button>
          ) : null}
        </div>
      ) : data ? (
        <>
          <TeamTable
            teams={data.items}
            onEdit={(team) => setDialog({ kind: "edit", team })}
            onMembers={(team) => setDialog({ kind: "members", team })}
            onDelete={(team) => setDialog({ kind: "delete", team })}
          />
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

      {dialog?.kind === "create" ? (
        <TeamFormDialog onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "edit" ? (
        <TeamFormDialog
          key={dialog.team.id}
          team={dialog.team}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "members" ? (
        <TeamMembersDialog
          key={dialog.team.id}
          team={dialog.team}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <DeleteTeamDialog
          key={dialog.team.id}
          team={dialog.team}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
