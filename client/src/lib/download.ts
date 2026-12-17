/** iPhones ask before saving and read the file only after the answer. */
const KEEP_URL_MS = 60_000;

/** Starts a download of an object URL the caller keeps and revokes itself. */
export function clickDownload(url: string, fileName: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
  }
}

/** Starts a download and revokes the URL later, also when the page has been left by then. */
export function downloadObjectUrl(url: string, fileName: string): void {
  clickDownload(url, fileName);
  window.setTimeout(() => URL.revokeObjectURL(url), KEEP_URL_MS);
}
