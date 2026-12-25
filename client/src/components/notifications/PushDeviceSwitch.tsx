"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { usePushDevice, useThisDeviceHash } from "@/hooks/usePushDevice";
import { isApiError } from "@/lib/api-error";
import {
  useGetPushConfigQuery,
  useListPushDevicesQuery,
  useSendTestPushMutation,
} from "@/store/api/notificationsApi";

function failureMessage(failure: unknown, fallback: string): string {
  return isApiError(failure) ? failure.message : fallback;
}

/**
 * "Push on this device": the switch, what stops it from working here, and a test button. Turning
 * it on asks the browser for permission, so it runs straight from the click.
 */
export function PushDeviceSwitch() {
  const { data: config, isLoading: configLoading } = useGetPushConfigQuery();
  const { data: devices } = useListPushDevicesQuery();
  const { support, permission, busy, turnOn, turnOff } = usePushDevice();
  const [sendTest, { isLoading: testing }] = useSendTestPushMutation();
  const [switchError, setSwitchError] = useState("");
  const hash = useThisDeviceHash(devices?.items);
  const on =
    hash !== null &&
    (devices?.items.some((device) => device.endpointHash === hash) ?? false);

  if (configLoading || !config) {
    return <Skeleton className="h-10 w-full max-w-md" />;
  }

  let note = on
    ? "On. Notices arrive here even when Vista is closed."
    : "Off on this device.";
  let disabled = busy;
  if (support === "needs-home-screen") {
    note =
      "Not supported here. On iPhone and iPad, add Vista to your Home Screen first, then open it from there.";
    disabled = true;
  } else if (support === "unsupported") {
    note = "Not supported here. This browser cannot receive push notices.";
    disabled = true;
  } else if (!config.enabled) {
    note = "Not set up on this server. Ask your administrator.";
    disabled = true;
  } else if (permission === "denied" && !on) {
    note =
      "Blocked in the browser settings. Allow notifications for this site in the address bar or site settings, then reload.";
    disabled = true;
  }

  async function change(next: boolean) {
    if (!config) return;
    setSwitchError("");
    try {
      if (next) {
        const result = await turnOn(config);
        if (result === "denied") {
          setSwitchError("Notifications were not allowed in the browser.");
        }
      } else {
        await turnOff();
      }
    } catch (failure) {
      const message = failureMessage(
        failure,
        next
          ? "Push could not be turned on. Try again."
          : "Push could not be turned off. Try again.",
      );
      setSwitchError(message);
      toast.error(message);
    }
  }

  async function test() {
    try {
      const result = await sendTest().unwrap();
      if (result.sent > 0) toast.success("Test sent. Check your notifications.");
      else toast.error("The test could not be delivered to any device.");
    } catch (failure) {
      toast.error(failureMessage(failure, "The test could not be sent."));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <Switch
          id="push-this-device"
          checked={on}
          disabled={disabled}
          aria-describedby="push-this-device-note"
          onCheckedChange={(next) => void change(next)}
          className="mt-1"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="push-this-device" className="text-sm font-medium">
            Push on this device
          </Label>
          <p
            id="push-this-device-note"
            className="text-sm text-muted-foreground"
          >
            {note}
          </p>
          {switchError ? (
            <p role="alert" className="text-sm text-destructive">
              {switchError}
            </p>
          ) : null}
        </div>
      </div>
      {on ? (
        <div>
          <Button
            type="button"
            variant="secondary"
            disabled={testing}
            onClick={() => void test()}
          >
            {testing ? "Sending…" : "Send a test"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
