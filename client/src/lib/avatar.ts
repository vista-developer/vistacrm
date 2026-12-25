import type { AvatarRef } from "@/types";

/** Mirrors server/src/common/constants.ts (plan 28d). */
export const AVATAR_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
/** The largest file the crop dialog opens; the crop itself is far smaller. */
export const AVATAR_SOURCE_MAX_BYTES = 20 * 1024 * 1024;
export const AVATAR_CROP_OUTPUT_PX = 512;
export const AVATAR_ACCEPT = "image/png,image/jpeg,image/webp";

const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** The path of a picture on the API. The id changes with every upload, so it can be cached. */
export function avatarContentPath(avatar: AvatarRef): string {
  return `/user-avatars/${avatar.id}/content`;
}

/** A quick message about a chosen file before it is opened; the server decides in the end. */
export function checkAvatarSource(file: File): string | null {
  if (file.size === 0) return "Choose a picture";
  if (
    !ACCEPTED_TYPES.includes(file.type) ||
    !/\.(png|jpe?g|webp)$/i.test(file.name)
  ) {
    return "Use a PNG, JPEG or WebP picture";
  }
  if (file.size > AVATAR_SOURCE_MAX_BYTES) {
    return "The picture must be 20 MB or smaller";
  }
  return null;
}
