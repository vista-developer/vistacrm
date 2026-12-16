"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { OwnerSelect } from "@/components/common/OwnerSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useHandOver } from "@/hooks/useHandOver";
import { isApiError } from "@/lib/api-error";
import { countOf, pluralize } from "@/lib/ownership";
import { useGetOwnedSummaryQuery } from "@/store/api/ownershipApi";
import { useDeactivateUserMutation } from "@/store/api/usersApi";
import type { AssigneeOption, UserSummary } from "@/types";

const countList = new Intl.ListFormat("en", { type: "conjunction" });
const GENERIC_ERROR = "Something went wrong. Try again.";

export function HandOverDialog({
  user,
  onClose,
  deactivateFirst = false,
}: {
  user: UserSummary;
  onClose: () => void;
  deactivateFirst?: boolean;
}) {
  const id = useId();
  const {
    currentData: summary,
    isLoading,
    isError,
    refetch,
  } = useGetOwnedSummaryQuery(
    { ownerId: user.id },
    { refetchOnMountOrArgChange: true },
  );
  const [owner, setOwner] = useState<AssigneeOption | null>(null);
  const [deactivated, setDeactivated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deactivate, { isLoading: deactivating }] = useDeactivateUserMutation();
  const { progress, start, resume } = useHandOver();
  const visible = useRef(false);
  useEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
    };
  }, []);

  const owned = summary?.items.filter(({ count }) => count > 0) ?? [];
  const steps = owned.filter(({ canMove }) => canMove);
  const modules = steps.map(({ entity }) => entity);
  const counts = countList.format(
    owned.map(({ entity, count }) => countOf(entity, count)),
  );
  const running = progress.phase === "running" || deactivating;
  const paused = progress.phase === "failed" || progress.phase === "stopped";
  const done = progress.phase === "done";
  const pickOwner =
    !isError &&
    steps.length > 0 &&
    !paused &&
    !done &&
    progress.phase === "idle";
  const fieldError = progress.fieldError;
  const canSubmit = deactivateFirst
    ? !deactivated || Boolean(owner && pickOwner)
    : Boolean(owner && pickOwner);
  const remaining = Math.max(0, progress.total - progress.moved);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || running) return;
    setError(null);
    if (deactivateFirst && !deactivated) {
      try {
        await deactivate(user.id).unwrap();
        toast.success(`${user.name} deactivated`);
        if (!visible.current) return;
        setDeactivated(true);
      } catch (failure) {
        setError(isApiError(failure) ? failure.message : GENERIC_ERROR);
        return;
      }
    }
    if (owner && pickOwner) {
      start({ fromUserId: user.id, newOwnerId: owner.id, steps });
    } else {
      onClose();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !running) onClose();
      }}
    >
      <DialogContent showCloseButton={!running}>
        <DialogHeader>
          <DialogTitle>
            {deactivateFirst && !deactivated
              ? `Deactivate ${user.name}?`
              : `Move records of ${user.name}`}
          </DialogTitle>
          <DialogDescription>
            {deactivateFirst && !deactivated
              ? "They are signed out immediately and cannot sign in."
              : deactivated
                ? `${user.name} is deactivated.`
                : "Assign their records to another person."}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={confirm}>
          {!paused && !done && !running ? (
            <div className="grid gap-2">
              {isLoading ? (
                <Skeleton
                  className="h-5 w-3/4"
                  aria-label="Loading assigned records"
                />
              ) : null}
              {isError ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    Assigned records could not be loaded.
                    {deactivateFirst
                      ? " You can still deactivate this user."
                      : ""}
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
              {summary && !isError ? (
                <>
                  <p>
                    {counts
                      ? `${counts} assigned to ${user.name}, including archived records.`
                      : summary.complete
                        ? `No records are assigned to ${user.name}.`
                        : "No assigned records are visible to you."}
                  </p>
                  {!summary.complete ? (
                    <p className="text-muted-foreground">
                      They may have other assignments you can&apos;t see.
                    </p>
                  ) : null}
                  {owned.length > steps.length ? (
                    <p className="text-muted-foreground">
                      Your permissions only allow you to move some of these
                      records.
                    </p>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
          {pickOwner ? (
            <div className="grid gap-2">
              <Label htmlFor={id}>Assign to</Label>
              <OwnerSelect
                id={id}
                modules={modules}
                excludeId={user.id}
                value={owner}
                onChange={setOwner}
                disabled={running}
                invalid={Boolean(fieldError)}
                describedBy={
                  fieldError
                    ? `${id}-error`
                    : deactivateFirst && !deactivated
                      ? `${id}-help`
                      : undefined
                }
              />
              {deactivateFirst && !deactivated ? (
                <p id={`${id}-help`} className="text-muted-foreground">
                  Leave empty to keep them with {user.name}. You can move them
                  later from this list.
                </p>
              ) : null}
              {fieldError ? (
                <p id={`${id}-error`} className="text-destructive" role="alert">
                  {fieldError}
                </p>
              ) : null}
            </div>
          ) : null}
          {progress.phase !== "idle" ? (
            <p role="status" className="tabular-nums">
              {done
                ? `Moved ${pluralize(progress.moved, "record", "records")}.`
                : `Moved ${progress.moved.toLocaleString("en")} of ${Math.max(progress.total, progress.moved).toLocaleString("en")}`}
            </p>
          ) : null}
          {paused && deactivated ? (
            <p>
              {user.name} is deactivated, but{" "}
              {pluralize(remaining, "record still needs", "records still need")}{" "}
              to move.
            </p>
          ) : null}
          {error || progress.message ? (
            <Alert variant="destructive">
              <AlertDescription>{error ?? progress.message}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={running}
              onClick={onClose}
            >
              {done ||
              paused ||
              deactivated ||
              (!deactivateFirst && !pickOwner && !running)
                ? "Close"
                : "Cancel"}
            </Button>
            {paused ? (
              <Button type="button" onClick={resume}>
                Continue
              </Button>
            ) : null}
            {running ||
            (!done &&
              !paused &&
              (pickOwner || (deactivateFirst && !deactivated))) ? (
              <Button
                type="submit"
                variant={
                  deactivateFirst && !deactivated ? "destructive" : "default"
                }
                disabled={!canSubmit || running}
              >
                {deactivating
                  ? "Deactivating…"
                  : running
                    ? "Moving…"
                    : deactivateFirst && !deactivated
                      ? owner && pickOwner
                        ? "Deactivate and move records"
                        : "Deactivate user"
                      : "Move records"}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
