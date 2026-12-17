/**
 * `fetch` cannot report upload progress, so a request that carries a progress key is sent with
 * `XMLHttpRequest` and answered with a normal `Response`. Every other request goes to `fetch`
 * untouched. Used only as the `fetchFn` of `fetchBaseQuery` in `baseApi`; no component calls it.
 *
 * The key travels in a request header so the base query, token refresh and error handling stay the
 * same for uploads. `registerUploadProgress` makes a key. The header never reaches the network.
 * The body is read from the `Request` on every send, so a retry after a token refresh (which
 * builds a new `Request` from the same `FormData`) sends the whole file again.
 */
export const UPLOAD_PROGRESS_HEADER = "x-upload-progress-key";

type ProgressListener = (loaded: number, total: number) => void;

const listeners = new Map<string, ProgressListener>();
let counter = 0;

/** Returns a key to send as the progress header, and a function that forgets it. */
export function registerUploadProgress(listener: ProgressListener): {
  key: string;
  release: () => void;
} {
  const key = `upload-${++counter}`;
  listeners.set(key, listener);
  return { key, release: () => listeners.delete(key) };
}

function parseHeaders(raw: string): Headers {
  const headers = new Headers();
  for (const line of raw.trim().split(/[\r\n]+/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    try {
      headers.append(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
    } catch {
      // A header the browser exposes but Headers refuses; nothing here needs it.
      continue;
    }
  }
  return headers;
}

function abortError() {
  return new DOMException("The upload was cancelled", "AbortError");
}

async function sendWithXhr(
  request: Request,
  listener: ProgressListener | undefined,
): Promise<Response> {
  if (request.signal.aborted) throw abortError();
  const body = await request.arrayBuffer();
  // Cancelled while the file was being read.
  if (request.signal.aborted) throw abortError();
  return new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const done = () => request.signal.removeEventListener("abort", onAbort);

    xhr.open(request.method, request.url);
    xhr.withCredentials = request.credentials === "include";
    xhr.responseType = "arraybuffer";
    request.headers.forEach((value, name) => {
      if (name.toLowerCase() !== UPLOAD_PROGRESS_HEADER)
        xhr.setRequestHeader(name, value);
    });
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) listener?.(event.loaded, event.total);
    };
    xhr.onload = () => {
      done();
      const noBody = xhr.status === 204 || xhr.status === 205;
      resolve(
        new Response(noBody ? null : xhr.response, {
          status: xhr.status,
          statusText: xhr.statusText,
          headers: parseHeaders(xhr.getAllResponseHeaders()),
        }),
      );
    };
    xhr.onerror = () => {
      done();
      reject(new TypeError("Network request failed"));
    };
    xhr.ontimeout = xhr.onerror;
    xhr.onabort = () => {
      done();
      reject(abortError());
    };
    request.signal.addEventListener("abort", onAbort);
    xhr.send(body);
  });
}

/** Drop-in for `fetch` in `fetchBaseQuery`. */
export const uploadAwareFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> => {
  const request = input instanceof Request ? input : new Request(input, init);
  const key = request.headers.get(UPLOAD_PROGRESS_HEADER);
  if (!key) return fetch(request);
  return sendWithXhr(request, listeners.get(key));
};
