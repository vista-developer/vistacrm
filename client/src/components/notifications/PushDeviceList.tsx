"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { usePushDevice, useThisDeviceHash } from "@/hooks/usePushDevice";
import { isApiError } from "@/lib/api-error";
import { formatNotificationTime } from "@/lib/notifications";
import {
  useListPushDevicesQuery,
  useRemovePushDeviceMutation,
} from "@/store/api/notificationsApi";
import type { PushDevice } from "@/types";

/**
 * The person's push devices, with remove. Removing this browser's own device calls `turnOff`, which
 * unsubscribes the browser and deletes the row, so it shows push Off on next load. A device removed
 * from another browser only loses its row; that browser may register itself again on its own next
 * load (plan 28c 6.6).
 */
export function PushDeviceList() {
  const timeZone = useCompanyTimeZone();
  const { data, isLoading, isError, refetch, isFetching } =
    useListPushDevicesQuery();
  const [removeDevice, { isLoading: removingRow }] = useRemovePushDeviceMutation();
  const [target, setTarget] = useState<PushDevice | null>(null);
  const hash = useThisDeviceHash(data?.items);
  const { turnOff, busy } = usePushDevice();
  const removing = removingRow || busy;

  async function confirmRemove() {
    if (!target) return;
    try {
      if (hash !== null && target.endpointHash === hash) {
        // This browser: unsubscribe it and delete the row, so it shows push Off on next load.
        await turnOff();
      } else {
        await removeDevice(target.id).unwrap();
      }
      toast.success("Device removed");
      setTarget(null);
    } catch (failure) {
      toast.error(
        isApiError(failure) ? failure.message : "The device could not be removed.",
      );
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading devices">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Your devices could not be loaded.</AlertTitle>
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
    );
  }

  if (data.items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Push is not on for any device.
      </p>
    );
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Device</TableHead>
            <TableHead>Added</TableHead>
            <TableHead>Last delivered</TableHead>
            <TableHead className="w-24 text-end">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.items.map((device) => (
            <TableRow key={device.id}>
              <TableCell>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {device.label ?? "Unnamed device"}
                  </span>
                  {device.endpointHash === hash ? (
                    <Badge variant="secondary">This device</Badge>
                  ) : null}
                  {device.failing ? (
                    <Badge variant="outline">Not delivering</Badge>
                  ) : null}
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {formatNotificationTime(device.createdAt, timeZone)}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {device.lastSuccessAt
                  ? formatNotificationTime(device.lastSuccessAt, timeZone)
                  : "Never"}
              </TableCell>
              <TableCell className="text-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setTarget(device)}
                >
                  Remove
                  <span className="sr-only"> {device.label ?? "device"}</span>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <AlertDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this device?</AlertDialogTitle>
            <AlertDialogDescription>
              {target?.label ?? "This device"} will stop receiving push notices.
              You can turn push on again from that device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              onClick={(event) => {
                event.preventDefault();
                void confirmRemove();
              }}
            >
              {removing ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
