/**
 * A file answer is not the `{ success, data }` envelope, so it is read here: a good answer
 * becomes an object URL (a string, never a Blob, so the store holds nothing heavy) and an error
 * keeps its JSON envelope. The caller revokes the URL.
 */
export async function fileResponseHandler(
  response: Response,
): Promise<unknown> {
  if (response.ok) {
    return { success: true, data: URL.createObjectURL(await response.blob()) };
  }
  return response.json();
}

/** Decodes a percent-encoded file name, or null when it is not valid. */
function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/** The file name in a `Content-Disposition` header (`filename*` first), or null. */
export function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*=(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  const decoded = encoded?.[1] ? safeDecode(encoded[1].trim()) : null;
  if (decoded) return decoded;
  const plain = /filename="?([^";]+)"?/.exec(header);
  return plain?.[1]?.trim() || null;
}

/**
 * Like `fileResponseHandler`, and also reads the file name the server chose, so the saved file
 * has the same name as the one the server made. The caller revokes the URL.
 */
export async function exportFileResponseHandler(
  response: Response,
): Promise<unknown> {
  if (response.ok) {
    const blob = await response.blob();
    return {
      success: true,
      data: {
        url: URL.createObjectURL(blob),
        fileName: fileNameFromDisposition(
          response.headers.get("Content-Disposition"),
        ),
      },
    };
  }
  return response.json();
}
