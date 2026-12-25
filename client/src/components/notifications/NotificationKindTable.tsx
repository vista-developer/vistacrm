"use client";

import { Fragment, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import { isApiError } from "@/lib/api-error";
import {
  kindApplies,
  NOTIFICATION_KIND_LABELS,
  PREFERENCE_GROUPS,
} from "@/lib/notifications";
import { useGetMeQuery } from "@/store/api/authApi";
import {
  useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
} from "@/store/api/notificationsApi";
import type { NotificationKind, NotificationPreferenceItem } from "@/types";

const POPUP_CHOICES = ["on", "off"] as const;

type Channel = "inApp" | "push";

/** What each switch shows while a save is running; removed when it finishes. */
type Pending = Partial<Record<string, boolean>>;

function pendingKey(kind: NotificationKind, channel: Channel): string {
  return `${kind}:${channel}`;
}

/**
 * "Which notices": a Bell and a Push switch per kind, each saved at once. A kind the bell cannot
 * lose is shown on and disabled. Above the table, the pop-up choice, which is kept on this device.
 */
export function NotificationKindTable() {
  const { data: me } = useGetMeQuery();
  const { data, isLoading, isError, refetch, isFetching } =
    useGetNotificationPreferencesQuery();
  const [update] = useUpdateNotificationPreferencesMutation();
  const [pending, setPending] = useState<Pending>({});
  const { stored: popupChoice, choose: choosePopup } = useStoredChoice(
    "notifications.popups",
    POPUP_CHOICES,
  );

  async function change(
    item: NotificationPreferenceItem,
    channel: Channel,
    value: boolean,
  ) {
    const key = pendingKey(item.kind, channel);
    setPending((current) => ({ ...current, [key]: value }));
    try {
      await update({
        items: [
          {
            kind: item.kind,
            inApp: channel === "inApp" ? value : item.inApp,
            push: channel === "push" ? value : item.push,
          },
        ],
      }).unwrap();
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? (failure.fieldErrors?.["items.0.inApp"]?.[0] ?? failure.message)
          : "The setting could not be saved. Try again.",
      );
    } finally {
      setPending((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <Switch
          id="notification-popups"
          checked={popupChoice !== "off"}
          className="mt-1"
          aria-describedby="notification-popups-note"
          onCheckedChange={(next) => choosePopup(next ? "on" : "off")}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="notification-popups" className="text-sm font-medium">
            Pop-up messages in the app
          </Label>
          <p
            id="notification-popups-note"
            className="text-sm text-muted-foreground"
          >
            A small message when a new notice arrives. Saved on this device only.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading notice settings">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : isError || !data ? (
        <Alert variant="destructive">
          <AlertTitle>Your notice settings could not be loaded.</AlertTitle>
          <AlertDescription>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              {isFetching ? "Retrying…" : "Retry"}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Notice</TableHead>
              <TableHead className="w-20 text-center">Bell</TableHead>
              <TableHead className="w-20 text-center">Push</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {PREFERENCE_GROUPS.map((group) => {
              const items = group.kinds
                .filter((kind) => kindApplies(me, kind))
                .map((kind) => data.items.find((item) => item.kind === kind))
                .filter(
                  (item): item is NotificationPreferenceItem =>
                    item !== undefined,
                );
              if (items.length === 0) return null;
              return (
                <Fragment key={group.title}>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableCell
                      colSpan={3}
                      className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
                    >
                      {group.title}
                    </TableCell>
                  </TableRow>
                  {items.map((item) => {
                    const label = NOTIFICATION_KIND_LABELS[item.kind];
                    const bell =
                      pending[pendingKey(item.kind, "inApp")] ?? item.inApp;
                    const push =
                      pending[pendingKey(item.kind, "push")] ?? item.push;
                    return (
                      <TableRow key={item.kind}>
                        <TableCell>{label}</TableCell>
                        <TableCell className="text-center">
                          {item.inAppLocked ? (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <span
                                    tabIndex={0}
                                    className="inline-flex rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                  />
                                }
                              >
                                <Switch
                                  checked
                                  disabled
                                  aria-label={`Bell: ${label} (always shown)`}
                                />
                              </TooltipTrigger>
                              <TooltipContent>Always shown</TooltipContent>
                            </Tooltip>
                          ) : (
                            <Switch
                              checked={bell}
                              disabled={
                                pending[pendingKey(item.kind, "inApp")] !==
                                undefined
                              }
                              aria-label={`Bell: ${label}`}
                              onCheckedChange={(next) =>
                                void change(item, "inApp", next)
                              }
                            />
                          )}
                        </TableCell>
                        <TableCell className="text-center">
                          <Switch
                            checked={push}
                            disabled={
                              pending[pendingKey(item.kind, "push")] !==
                              undefined
                            }
                            aria-label={`Push: ${label}`}
                            onCheckedChange={(next) =>
                              void change(item, "push", next)
                            }
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
