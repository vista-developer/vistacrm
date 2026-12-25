"use client";

import { ContentSurface } from "@/components/layout/ContentSurface";
import { NotificationKindTable } from "@/components/notifications/NotificationKindTable";
import { PushDeviceList } from "@/components/notifications/PushDeviceList";
import { PushDeviceSwitch } from "@/components/notifications/PushDeviceSwitch";

function Block({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Profile, Notifications: push on this device, the person's devices, and which notices go where. */
export function NotificationSettings() {
  return (
    <ContentSurface id="notifications" className="scroll-mt-20">
      <div className="mb-4">
        <h2 className="text-base font-semibold">Notifications</h2>
        <p className="text-sm text-muted-foreground">
          Choose how you hear about new notices: in the bell, as pop-ups, and as
          push notices when Vista is closed.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Block title="This device">
            <PushDeviceSwitch />
          </Block>
          <Block
            title="Your devices"
            hint="Browsers where push is on for your account."
          >
            <PushDeviceList />
          </Block>
        </div>
        <Block
          title="Which notices"
          hint="Bell is the list in the header. Push reaches your devices with Vista closed."
        >
          <NotificationKindTable />
        </Block>
      </div>
    </ContentSurface>
  );
}
