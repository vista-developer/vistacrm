"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ListPagination } from "@/components/common/ListPagination";
import { OptionSelect } from "@/components/common/OptionSelect";
import { UserAssignmentDialog } from "@/components/users/UserAssignmentDialog";
import { UserCreateDialog } from "@/components/users/UserCreateDialog";
import { SetPasswordDialog } from "@/components/users/SetPasswordDialog";
import { UserEditDialog } from "@/components/users/UserEditDialog";
import {
  UserStatusDialog,
  type UserStatusMode,
} from "@/components/users/UserStatusDialog";
import { HandOverDialog } from "@/components/ownership/HandOverDialog";
import { usePermission } from "@/hooks/usePermission";
import { UserTable } from "@/components/users/UserTable";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import {
  useListRoleOptionsQuery,
  useListTeamsQuery,
  useListUsersQuery,
  useResendInviteMutation,
  useSendPasswordResetLinkMutation,
} from "@/store/api/usersApi";
import { isApiError } from "@/lib/api-error";
import type { ListUsersParams, UserStatusFilter, UserSummary } from "@/types";

const PAGE_SIZE = 25;
const ALL = "all";
const NO_TEAM = "none";
const DEFAULT_STATUS = "default";

const STATUS_ITEMS = [
  { value: DEFAULT_STATUS, label: "Active and invited" },
  { value: "ACTIVE", label: "Active" },
  { value: "INVITED", label: "Invited" },
  { value: "INACTIVE", label: "Inactive" },
  { value: "ALL", label: "All statuses" },
];

function isStatusFilter(value: string | null): value is UserStatusFilter {
  return (
    value === "ACTIVE" ||
    value === "INVITED" ||
    value === "INACTIVE" ||
    value === "ALL"
  );
}

type Dialog =
  | { kind: "create" }
  | { kind: "edit"; user: UserSummary }
  | { kind: "assign"; user: UserSummary }
  | { kind: "move"; user: UserSummary }
  | { kind: "password"; user: UserSummary }
  | { kind: "status"; user: UserSummary; mode: UserStatusMode };

export function UsersManagement() {
  const { searchParams, setParams, clear } = useUrlQuery();
  const urlSearch = searchParams.get("q") ?? "";
  const roleId = searchParams.get("role");
  const teamParam = searchParams.get("team");
  const statusParam = searchParams.get("status");
  const page = parsePage(searchParams.get("page"));

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(searchText.trim(), 300);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const canAssignAccounts = usePermission("ACCOUNTS", "assign");
  const canAssignContacts = usePermission("CONTACTS", "assign");
  const canAssignLeads = usePermission("LEADS", "assign");
  const canAssignDeals = usePermission("DEALS", "assign");
  useEffect(() => () => setDialog(null), []);

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "user-search";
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

  const params: ListUsersParams = {
    page,
    limit: PAGE_SIZE,
    search: urlSearch || undefined,
    roleId: roleId ?? undefined,
    teamId: teamParam && teamParam !== NO_TEAM ? teamParam : undefined,
    noTeam: teamParam === NO_TEAM ? true : undefined,
    status: isStatusFilter(statusParam) ? statusParam : undefined,
  };

  const { data, isLoading, isError, isFetching, refetch } =
    useListUsersQuery(params);
  const { data: roleData } = useListRoleOptionsQuery();
  const { data: teamData } = useListTeamsQuery({ limit: 100 }); // 100 is the API maximum
  const [resendInvite] = useResendInviteMutation();
  const [sendResetLink] = useSendPasswordResetLinkMutation();
  const [sendingLinkFor, setSendingLinkFor] = useState<string | null>(null);

  // Assignable roles plus any role present in the current results, so roles the
  // caller can see but not assign remain filterable.
  const roleMap = new Map<string, string>();
  for (const r of roleData?.items ?? []) roleMap.set(r.id, r.name);
  for (const u of data?.items ?? []) roleMap.set(u.role.id, u.role.name);
  const roleItems = [
    { value: ALL, label: "All roles" },
    ...Array.from(roleMap, ([value, label]) => ({ value, label })).sort(
      (a, b) => a.label.localeCompare(b.label),
    ),
  ];
  const teamItems = [
    { value: ALL, label: "All teams" },
    { value: NO_TEAM, label: "No team" },
    ...(teamData?.items ?? []).map((t) => ({ value: t.id, label: t.name })),
  ];

  const filtered = Boolean(
    urlSearch || roleId || teamParam || isStatusFilter(statusParam),
  );

  async function handleResend(user: UserSummary) {
    try {
      const result = await resendInvite(user.id).unwrap();
      if (result.inviteEmailSent) toast.success(`Invite sent to ${user.email}`);
      else
        toast.warning("The invite email could not be sent. Try again shortly.");
    } catch (err) {
      toast.error(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  async function handleSendResetLink(user: UserSummary) {
    if (sendingLinkFor) return;
    setSendingLinkFor(user.id);
    try {
      const result = await sendResetLink(user.id).unwrap();
      if (result.emailSent) {
        toast.success(
          `Password reset link sent to ${user.email}. It works for ${result.expiresInMinutes} minutes.`,
        );
      } else {
        toast.warning(
          "The email could not be sent. Try again in a minute, or use Set password.",
        );
      }
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This user no longer exists.");
      } else {
        toast.error(
          isApiError(err) ? err.message : "Something went wrong. Try again.",
        );
      }
    } finally {
      setSendingLinkFor(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5 sm:max-w-xs">
          <label htmlFor="user-search" className="text-sm font-medium">
            Search
          </label>
          <Input
            id="user-search"
            type="search"
            placeholder="Name or email"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="user-filter-role" className="text-sm font-medium">
            Role
          </label>
          <OptionSelect
            id="user-filter-role"
            className="w-44"
            value={roleId ?? ALL}
            options={roleItems}
            onChange={(next) => setParams({ role: next === ALL ? null : next })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="user-filter-team" className="text-sm font-medium">
            Team
          </label>
          <OptionSelect
            id="user-filter-team"
            className="w-44"
            value={teamParam ?? ALL}
            options={teamItems}
            onChange={(next) => setParams({ team: next === ALL ? null : next })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="user-filter-status" className="text-sm font-medium">
            Status
          </label>
          <OptionSelect
            id="user-filter-status"
            className="w-44"
            value={isStatusFilter(statusParam) ? statusParam : DEFAULT_STATUS}
            options={STATUS_ITEMS}
            onChange={(next) =>
              setParams({ status: next === DEFAULT_STATUS ? null : next })
            }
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
            Add user
          </Button>
        </PermissionGate>
      </div>

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading users"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Users could not be loaded</AlertTitle>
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
            No users match these filters.
          </p>
          {filtered ? (
            <Button
              variant="secondary"
              onClick={() => {
                setSearchText("");
                clear();
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : data ? (
        <>
          <UserTable
            users={data.items}
            onEdit={(user) => setDialog({ kind: "edit", user })}
            onAssign={(user) => setDialog({ kind: "assign", user })}
            onStatus={(user, mode) => setDialog({ kind: "status", user, mode })}
            onResend={handleResend}
            onSendResetLink={handleSendResetLink}
            sendingLinkFor={sendingLinkFor}
            onSetPassword={(user) => setDialog({ kind: "password", user })}
            onMove={
              canAssignAccounts ||
              canAssignContacts ||
              canAssignLeads ||
              canAssignDeals
                ? (user) => setDialog({ kind: "move", user })
                : undefined
            }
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
        <UserCreateDialog onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "edit" ? (
        <UserEditDialog
          key={dialog.user.id}
          user={dialog.user}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "assign" ? (
        <UserAssignmentDialog
          key={dialog.user.id}
          user={dialog.user}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "move" ? (
        <HandOverDialog
          key={dialog.user.id}
          user={dialog.user}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "password" ? (
        <SetPasswordDialog
          key={dialog.user.id}
          user={dialog.user}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "status" ? (
        <UserStatusDialog
          key={dialog.user.id}
          user={dialog.user}
          mode={dialog.mode}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
