import { formatBytes } from "@/lib/attachments";
import type { BrandImageUploadKind, TemplateImageSlot } from "@/types";

/** The five image slots of a template, their library kind and limits (plan 19a 5.7). */
export const IMAGE_SLOTS: {
  slot: TemplateImageSlot;
  kind: BrandImageUploadKind;
  label: string;
  /** Used in "The cover photo must be 5 MB or smaller". */
  noun: string;
  maxBytes: number;
  hint: string;
  /** Where it shows in the document. */
  where: string;
}[] = [
  {
    slot: "cover",
    kind: "COVER",
    label: "Cover photo",
    noun: "cover photo",
    maxBytes: 5 * 1024 * 1024,
    hint: "JPEG recommended for photos, up to 5 MB",
    where: "The photo on the cover page.",
  },
  {
    slot: "watermark",
    kind: "WATERMARK",
    label: "Watermark",
    noun: "brand watermark",
    maxBytes: 1024 * 1024,
    hint: "PNG or JPEG, up to 1 MB",
    where: "Faint, in the centre of every page.",
  },
  {
    slot: "clientLogos",
    kind: "CLIENT_LOGOS",
    label: "Client logos",
    noun: "client logos image",
    maxBytes: 3 * 1024 * 1024,
    hint: "PNG or JPEG, up to 3 MB",
    where: "In Our existing clients.",
  },
  {
    slot: "footerStrip",
    kind: "FOOTER_STRIP",
    label: "Footer brand strip",
    noun: "footer brand strip",
    maxBytes: 2 * 1024 * 1024,
    hint: "PNG or JPEG, up to 2 MB",
    where: "Along the bottom edge of every page.",
  },
  {
    slot: "qrCode",
    kind: "QR_CODE",
    label: "QR code",
    noun: "QR code image",
    maxBytes: 512 * 1024,
    hint: "PNG or JPEG, up to 512 kB",
    where: "Top right of every page.",
  },
];

export const SLOT_BY_KIND = Object.fromEntries(
  IMAGE_SLOTS.map((entry) => [entry.kind, entry]),
) as Record<BrandImageUploadKind, (typeof IMAGE_SLOTS)[number]>;

export const SLOT_INFO = Object.fromEntries(
  IMAGE_SLOTS.map((entry) => [entry.slot, entry]),
) as Record<TemplateImageSlot, (typeof IMAGE_SLOTS)[number]>;

export const IMAGE_TYPE_MESSAGE = "Use a PNG or JPEG image";

/** The first problem with a file before it is sent. The server decides in the end. */
export function checkBrandImageFile(
  kind: BrandImageUploadKind,
  file: File,
): string | null {
  if (file.size === 0) return "Choose an image";
  if (
    !["image/png", "image/jpeg"].includes(file.type) ||
    !/\.(png|jpe?g)$/i.test(file.name)
  )
    return IMAGE_TYPE_MESSAGE;
  const info = SLOT_BY_KIND[kind];
  if (file.size > info.maxBytes)
    return `The ${info.noun} must be ${formatLimit(info.maxBytes)} or smaller`;
  return null;
}

function formatLimit(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${bytes / (1024 * 1024)} MB` : `${bytes / 1024} kB`;
}

/** "Used by 2 templates, 5 quotations and 2 proformas". */
export function usageText(usage: { templates: number; quotations: number; proformas: number }): string {
  const parts: string[] = [];
  if (usage.templates > 0)
    parts.push(`${usage.templates} ${usage.templates === 1 ? "template" : "templates"}`);
  if (usage.quotations > 0)
    parts.push(`${usage.quotations} ${usage.quotations === 1 ? "quotation" : "quotations"}`);
  if (usage.proformas > 0)
    parts.push(`${usage.proformas} ${usage.proformas === 1 ? "proforma" : "proformas"}`);
  return parts.length > 0 ? `Used by ${parts.join(" and ")}` : "Not used";
}

export function imageSizeText(image: { byteSize: number; width: number; height: number }): string {
  return `${formatBytes(image.byteSize)} · ${image.width} x ${image.height}`;
}
