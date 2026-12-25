"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  currentSubscription,
  endpointHash,
  pushSupport,
  registerServiceWorker,
  samePublicKey,
  subscriptionBody,
  urlBase64ToUint8Array,
  type PushSupport,
} from "@/lib/push";
import { useAppDispatch, type AppDispatch } from "@/store";
import {
  notificationsApi,
  useSavePushDeviceMutation,
} from "@/store/api/notificationsApi";
import type { PushConfig } from "@/types";

export type PushPermission = NotificationPermission | "unsupported";

const permissionListeners = new Set<() => void>();

function subscribePermission(callback: () => void): () => void {
  permissionListeners.add(callback);
  return () => {
    permissionListeners.delete(callback);
  };
}

function readPermission(): PushPermission {
  return typeof Notification === "undefined"
    ? "unsupported"
    : Notification.permission;
}

function notifyPermissionChanged() {
  permissionListeners.forEach((listener) => listener());
}

function subscribeNothing(): () => void {
  return () => undefined;
}

/** What this browser can do with push, and what the person has allowed. Client-only values. */
export function usePushStatus(): {
  support: PushSupport;
  permission: PushPermission;
} {
  const support = useSyncExternalStore<PushSupport>(
    subscribeNothing,
    pushSupport,
    () => "unsupported",
  );
  const permission = useSyncExternalStore<PushPermission>(
    subscribePermission,
    readPermission,
    () => "unsupported",
  );
  return { support, permission };
}

/**
 * Removes this browser's push registration: the server's device row first, then the browser's
 * subscription. Does nothing when this browser has none. Throws when the server refuses, leaving the
 * browser subscribed so the two stay in step.
 */
export async function removeThisBrowserPush(
  dispatch: AppDispatch,
): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  const hash = await endpointHash(subscription.endpoint);
  const list = await dispatch(
    notificationsApi.endpoints.listPushDevices.initiate(undefined, {
      forceRefetch: true,
      subscribe: false,
    }),
  ).unwrap();
  const device = list.items.find((item) => item.endpointHash === hash);
  if (device) {
    await dispatch(
      notificationsApi.endpoints.removePushDevice.initiate(device.id),
    ).unwrap();
  }
  await subscription.unsubscribe();
}

/** Turning push on and off for this browser, and keeping it in step with the server on app load. */
export function usePushDevice() {
  const dispatch = useAppDispatch();
  const [saveDevice] = useSavePushDeviceMutation();
  const [busy, setBusy] = useState(false);
  const { support, permission } = usePushStatus();

  /** The hash of this browser's endpoint, or null when it has no subscription. */
  const thisDeviceHash = useCallback(async (): Promise<string | null> => {
    const subscription = await currentSubscription();
    return subscription ? endpointHash(subscription.endpoint) : null;
  }, []);

  /**
   * Asks permission, registers the worker, subscribes and tells the server. Returns "denied" when
   * the person says no in the browser's prompt. Throws the API error when the server refuses.
   */
  const turnOn = useCallback(
    async (config: PushConfig): Promise<"on" | "denied"> => {
      if (!config.enabled || !config.publicKey) {
        throw new Error("Push notifications are not set up on this server.");
      }
      setBusy(true);
      try {
        const result = await Notification.requestPermission();
        notifyPermissionChanged();
        if (result !== "granted") return "denied";
        const registration = await registerServiceWorker();
        await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (subscription && !samePublicKey(subscription, config.publicKey)) {
          await subscription.unsubscribe();
          subscription = null;
        }
        const created = subscription === null;
        subscription ??= await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.publicKey),
        });
        const body = subscriptionBody(subscription);
        if (!body) throw new Error("This browser did not give a push address.");
        try {
          await saveDevice(body).unwrap();
        } catch (failure) {
          // Do not leave a browser subscription the server does not know about.
          if (created) await subscription.unsubscribe();
          throw failure;
        }
        return "on";
      } finally {
        setBusy(false);
      }
    },
    [saveDevice],
  );

  const turnOff = useCallback(async (): Promise<void> => {
    setBusy(true);
    try {
      await removeThisBrowserPush(dispatch);
    } finally {
      setBusy(false);
    }
  }, [dispatch]);

  /**
   * Once per app load: when this browser already has a subscription and push is allowed, save it
   * again (an upsert that also moves a shared browser to the person now signed in), and replace one
   * made with an old server key. Never asks for permission.
   */
  const sync = useCallback(
    async (config: PushConfig): Promise<void> => {
      if (
        pushSupport() !== "supported" ||
        Notification.permission !== "granted" ||
        !config.enabled ||
        !config.publicKey
      ) {
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration("/");
      if (!registration) return;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) return;
      if (!samePublicKey(subscription, config.publicKey)) {
        await subscription.unsubscribe();
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.publicKey),
        });
      }
      const body = subscriptionBody(subscription);
      if (body) await saveDevice(body).unwrap();
    },
    [saveDevice],
  );

  return { support, permission, busy, thisDeviceHash, turnOn, turnOff, sync };
}

/**
 * The hash of this browser's push endpoint (null: no subscription), read again whenever `watch`
 * changes, for example the device list. Matches `PushDevice.endpointHash`.
 */
export function useThisDeviceHash(watch: unknown): string | null {
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void currentSubscription()
      .then((subscription) =>
        subscription ? endpointHash(subscription.endpoint) : null,
      )
      .catch(() => null)
      .then((value) => {
        if (!cancelled) setHash(value);
      });
    return () => {
      cancelled = true;
    };
  }, [watch]);
  return hash;
}
