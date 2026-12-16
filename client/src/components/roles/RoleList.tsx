"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { OptionSelect } from "@/components/common/OptionSelect";
import type { RoleSummary } from "@/types";

export function RoleList({
  roles,
  isLoading,
  isError,
  isFetching,
  onRetry,
  selectedId,
  onSelect,
  action,
}: {
  roles: RoleSummary[] | undefined;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  onRetry: () => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Add role button, rendered by the parent (permission gated). */
  action: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Roles</h2>
        {action}
      </div>
      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading roles"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertDescription>Roles could not be loaded.</AlertDescription>
          </Alert>
          <Button variant="secondary" onClick={onRetry} disabled={isFetching}>
            Retry
          </Button>
        </div>
      ) : !roles || roles.length === 0 ? (
        <p className="text-sm text-muted-foreground">No roles yet.</p>
      ) : (
        <>
          <div className="flex flex-col gap-1.5 lg:hidden">
            <label htmlFor="role-select" className="text-sm font-medium">
              Role
            </label>
            <OptionSelect
              id="role-select"
              className="w-full"
              value={selectedId ?? ""}
              options={roles.map((r) => ({ value: r.id, label: r.name }))}
              onChange={onSelect}
            />
          </div>
          <ul className="hidden flex-col gap-1 lg:flex">
            {roles.map((role) => {
              const selected = role.id === selectedId;
              return (
                <li key={role.id}>
                  <Button
                    type="button"
                    variant={selected ? "secondary" : "ghost"}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => onSelect(role.id)}
                    className="h-auto w-full flex-col items-start gap-1 py-2 text-start"
                  >
                    <span className="font-medium">{role.name}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted-foreground">
                      <span className="tabular-nums">
                        {role.userCount}{" "}
                        {role.userCount === 1 ? "user" : "users"}
                      </span>
                      {role.isSystem ? (
                        <Badge variant="outline">Built in</Badge>
                      ) : null}
                      {role.isDefault ? (
                        <Badge variant="outline">Default</Badge>
                      ) : null}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
