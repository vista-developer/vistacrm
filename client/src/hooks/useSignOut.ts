"use client";

import { useRouter } from "next/navigation";
import { useCloseLive } from "@/components/notifications/LiveNotifications";
import { PUSH_SIGN_OUT_WAIT_MS } from "@/lib/constants";
import { removeThisBrowserPush } from "@/hooks/usePushDevice";
import { useAppDispatch } from "@/store";
import { useLogoutMutation } from "@/store/api/authApi";

export function useSignOut() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const closeLive = useCloseLive();
  const [logout, { isLoading }] = useLogoutMutation();

  async function signOut() {
    // Best effort, at most a few seconds: a shared browser must not keep the previous person's push.
    await Promise.race([
      removeThisBrowserPush(dispatch).catch(() => {
        console.warn("[useSignOut] push removal failed");
      }),
      new Promise<void>((resolve) =>
        setTimeout(resolve, PUSH_SIGN_OUT_WAIT_MS),
      ),
    ]);
    closeLive();
    await logout();
    router.replace("/login");
  }

  return { signOut, isSigningOut: isLoading };
}
