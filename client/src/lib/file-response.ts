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
