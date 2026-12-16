/** A download keeps its URL briefly after the user agent starts reading it. */
export function downloadObjectUrl(url: string, fileName: string): () => void {
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
  }
  const timer = window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return () => {
    window.clearTimeout(timer);
    URL.revokeObjectURL(url);
  };
}
