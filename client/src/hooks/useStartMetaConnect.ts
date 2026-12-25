"use client";

import { useState } from "react";
import { isApiError } from "@/lib/api-error";
import { useStartMetaConnectMutation } from "@/store/api/metaLeadsApi";

/**
 * Starts the Facebook sign-in: asks the server for a one-use link, then sends this tab to it
 * (same tab, plan 28 Q10). Used by Connect and Reconnect. Facebook sends the person back to
 * `/settings/integrations/meta/callback`.
 */
export function useStartMetaConnect() {
  const [startMutation, { isLoading }] = useStartMetaConnectMutation();
  const [error, setError] = useState<string | null>(null);
  // Stays true after the browser is sent away, so the button cannot be pressed twice.
  const [leaving, setLeaving] = useState(false);

  async function start() {
    if (isLoading || leaving) return;
    setError(null);
    try {
      const { dialogUrl } = await startMutation().unwrap();
      setLeaving(true);
      window.location.assign(dialogUrl);
    } catch (err) {
      setError(
        isApiError(err)
          ? err.message
          : "Something went wrong. Try again.",
      );
    }
  }

  return { start, starting: isLoading || leaving, error, clearError: () => setError(null) };
}
