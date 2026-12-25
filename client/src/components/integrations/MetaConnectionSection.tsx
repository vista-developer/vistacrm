"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Facebook01Icon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import { OwnerSelect } from "@/components/common/OwnerSelect";
import { SettingRow } from "@/components/common/SettingRow";
import { DisconnectMetaDialog } from "@/components/integrations/DisconnectMetaDialog";
import { IntegrationStatusBadge } from "@/components/integrations/IntegrationStatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { usePermission } from "@/hooks/usePermission";
import { useStartMetaConnect } from "@/hooks/useStartMetaConnect";
import { isApiError } from "@/lib/api-error";
import {
  integrationBadgeState,
  META_PROBLEM_TEXT,
} from "@/lib/integrations";
import { fullDateTime } from "@/lib/relative-time";
import { useSetMetaFallbackOwnerMutation } from "@/store/api/metaLeadsApi";
import type { AssigneeOption, MetaIntegrationState } from "@/types";

/** Facebook warns us 14 days ahead; so do we (plan 28 section 5.11). */
const DATA_ACCESS_WARN_DAYS = 14;

/** The connection row, and below it who gets leads when a holding person cannot. */
export function MetaConnectionSection({
  state,
  canConfigure,
}: {
  state: MetaIntegrationState;
  canConfigure: boolean;
}) {
  const timeZone = useCompanyTimeZone();
  const connect = useStartMetaConnect();
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [now] = useState(() => Date.now());

  const badge = integrationBadgeState(state);
  const connected = state.status === "CONNECTED" || state.status === "NEEDS_RECONNECT";
  const expiresSoon =
    state.dataAccessExpiresAt !== null &&
    new Date(state.dataAccessExpiresAt).getTime() - now <=
      DATA_ACCESS_WARN_DAYS * 86_400_000;

  return (
    <>
      <SettingRow
        id="meta-connection"
        title="Connection"
        hint="Sign in with the Facebook account that manages your Pages."
      >
        <div className="grid max-w-2xl gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <IntegrationStatusBadge state={badge} />
            {connected && state.facebookUserName ? (
              <p className="text-sm wrap-anywhere">
                Connected as <span className="font-medium">{state.facebookUserName}</span>
                {state.connectedBy ? <> by {state.connectedBy.name}</> : null}
                {state.connectedAt ? (
                  <> on {fullDateTime(state.connectedAt, timeZone)}</>
                ) : null}
              </p>
            ) : null}
          </div>

          {!state.configured ? (
            <Alert>
              <AlertTitle>Not set up on the server</AlertTitle>
              <AlertDescription>
                The Meta integration is not set up on the server. Ask whoever
                runs the server to add the Meta settings.
              </AlertDescription>
            </Alert>
          ) : null}

          {state.status === "NEEDS_RECONNECT" && state.problem ? (
            <Alert variant="destructive">
              <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" />
              <AlertTitle>Facebook needs your attention</AlertTitle>
              <AlertDescription>
                {META_PROBLEM_TEXT[state.problem]}
                {state.problem === "PERMISSIONS_MISSING" &&
                state.missingPermissions.length > 0 ? (
                  <> Missing: {state.missingPermissions.join(", ")}.</>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          {state.status === "CONNECTED" && expiresSoon && state.dataAccessExpiresAt ? (
            <Alert>
              <HugeiconsIcon icon={Alert02Icon} aria-hidden="true" />
              <AlertTitle>Facebook access ends soon</AlertTitle>
              <AlertDescription>
                Facebook access ends on{" "}
                {fullDateTime(state.dataAccessExpiresAt, timeZone)}. Reconnect to
                keep receiving leads.
              </AlertDescription>
            </Alert>
          ) : null}

          {state.configured && connected ? (
            <p className="text-sm text-muted-foreground tabular-nums">
              {state.counts.addedLast7Days} added in the last 7 days
              {state.counts.waiting > 0
                ? ` · ${state.counts.waiting} waiting`
                : ""}
              {state.counts.failed > 0 ? ` · ${state.counts.failed} failed` : ""}
            </p>
          ) : null}

          {connect.error ? (
            <p role="alert" className="text-sm text-destructive">
              {connect.error}
            </p>
          ) : null}

          {state.configured && canConfigure ? (
            <div className="flex flex-wrap gap-2">
              {connected ? (
                <>
                  <Button
                    type="button"
                    variant={state.status === "NEEDS_RECONNECT" ? "default" : "outline"}
                    className="max-md:h-11"
                    disabled={connect.starting}
                    onClick={() => void connect.start()}
                  >
                    {connect.starting ? (
                      <HugeiconsIcon
                        icon={Loading03Icon}
                        strokeWidth={2}
                        data-icon="inline-start"
                        aria-hidden
                        className="motion-safe:animate-spin"
                      />
                    ) : null}
                    Reconnect
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="max-md:h-11"
                    onClick={() => setDisconnectOpen(true)}
                  >
                    Disconnect
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  className="max-md:h-11"
                  disabled={connect.starting}
                  onClick={() => void connect.start()}
                >
                  {connect.starting ? (
                    <HugeiconsIcon
                      icon={Loading03Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                      aria-hidden
                      className="motion-safe:animate-spin"
                    />
                  ) : (
                    <HugeiconsIcon
                      icon={Facebook01Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                      aria-hidden
                    />
                  )}
                  Connect with Facebook
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </SettingRow>

      {state.configured && connected ? (
        <FallbackOwnerRow state={state} />
      ) : null}

      <DisconnectMetaDialog
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
      />
    </>
  );
}

function FallbackOwnerRow({ state }: { state: MetaIntegrationState }) {
  const canAssign = usePermission("LEADS", "assign");
  const canConfigure = usePermission("INTEGRATIONS", "configure");
  const [save, { isLoading }] = useSetMetaFallbackOwnerMutation();
  const [error, setError] = useState<string | null>(null);

  const value: AssigneeOption | null = state.fallbackOwner
    ? {
        id: state.fallbackOwner.id,
        name: state.fallbackOwner.name,
        roleName: state.fallbackOwner.isActive ? "" : "Inactive",
        invited: false,
      }
    : null;

  async function change(next: AssigneeOption | null) {
    if (!next || next.id === state.fallbackOwner?.id) return;
    setError(null);
    try {
      await save(next.id).unwrap();
    } catch (err) {
      setError(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return (
    <SettingRow
      id="meta-fallback"
      title="When nobody can receive a lead"
      hint="If a form's holding person can no longer hold leads, new leads go to this person instead."
    >
      <div className="grid max-w-md gap-1.5">
        <Label htmlFor="meta-fallback-owner">
          Fallback person
        </Label>
        <OwnerSelect
          id="meta-fallback-owner"
          modules={["LEADS"]}
          value={value}
          disabled={!canAssign || !canConfigure || isLoading}
          invalid={Boolean(error)}
          describedBy={error ? "meta-fallback-error" : undefined}
          onChange={(next) => void change(next)}
        />
        {!canAssign ? (
          <p className="text-sm text-muted-foreground">
            You need the right to assign leads to change this.
          </p>
        ) : null}
        {error ? (
          <p id="meta-fallback-error" role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </SettingRow>
  );
}
