import { PUSH_LABEL_MAX_LENGTH } from "@/lib/constants";

function isApplePhoneOrTablet(): boolean {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  // iPadOS reports itself as a Mac with a touch screen.
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
}

function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean })
    .standalone;
  return (
    iosStandalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

/** What stops push here: nothing, the browser lacks it, or an iPhone/iPad page not on the Home Screen. */
export type PushSupport = "supported" | "unsupported" | "needs-home-screen";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const apple = isApplePhoneOrTablet();
  const hasApis =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  if (hasApis) return "supported";
  // On iPhone and iPad the push APIs exist only in the installed web app.
  if (apple && !isStandalone()) return "needs-home-screen";
  return "unsupported";
}

export function isPushSupported(): boolean {
  return pushSupport() === "supported";
}

/** The VAPID key as the bytes `applicationServerKey` wants. */
export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** SHA-256 hex of the endpoint, the same value the server stores as `endpointHash`. */
export async function endpointHash(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(endpoint),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** "Chrome on Windows". Best effort from the user agent; never longer than the server accepts. */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  let browser = "Browser";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/.test(ua)) browser = "Opera";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Chrome\/|CriOS\//.test(ua)) browser = "Chrome";
  else if (/Safari\//.test(ua)) browser = "Safari";
  let system = "";
  if (/iPhone/.test(ua)) system = "iPhone";
  else if (/iPad/.test(ua)) system = "iPad";
  else if (/Android/.test(ua)) system = "Android";
  else if (/Windows/.test(ua)) system = "Windows";
  else if (/Macintosh|Mac OS X/.test(ua)) system = "Mac";
  else if (/CrOS/.test(ua)) system = "ChromeOS";
  else if (/Linux/.test(ua)) system = "Linux";
  const label = system ? `${browser} on ${system}` : browser;
  return label.slice(0, PUSH_LABEL_MAX_LENGTH);
}

/** True when the subscription was made with this public key. */
export function samePublicKey(
  subscription: PushSubscription,
  publicKey: string,
): boolean {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const wanted = urlBase64ToUint8Array(publicKey);
  const have = new Uint8Array(current);
  return (
    have.length === wanted.length && have.every((byte, i) => byte === wanted[i])
  );
}

/** The request body the API takes, built from a subscription (never `expirationTime`). */
export function subscriptionBody(
  subscription: PushSubscription,
): { endpoint: string; keys: { p256dh: string; auth: string }; label: string } | null {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) return null;
  return { endpoint: json.endpoint, keys: { p256dh, auth }, label: deviceLabel() };
}

/** The registration of `/sw.js` at scope `/`. Registering again returns the same one. */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

/** This browser's current subscription, or null when there is none or push is not available. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== "supported") return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}
