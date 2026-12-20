import {
  TEMPLATE_BLOCKS_MAX,
  TEMPLATE_CONTENT_MAX_BYTES,
  TEMPLATE_COVER_LABEL_MAX_LENGTH,
  TEMPLATE_CUSTOM_SECTIONS_MAX,
  TEMPLATE_DEFAULT_FIELD_MAX_LENGTH,
  TEMPLATE_DESCRIPTION_MAX_LENGTH,
  TEMPLATE_FIXED_SECTION_BLOCKS_MAX,
  TEMPLATE_NAME_MAX_LENGTH,
  TEMPLATE_PACKAGES_MAX,
  TEMPLATE_SECTIONS_MAX,
  TEMPLATE_SECTION_TITLE_MAX_LENGTH,
} from "@/lib/constants";
import {
  blockKeyFromServerPath,
  checkBlocks,
  cleanBlocks,
  toDrafts,
  type BlockDraft,
} from "@/lib/document-blocks";
import type {
  BrandImageRef,
  PricingStyle,
  QuotationTemplateDetail,
  SectionKind,
  TemplateContent,
  TemplateImageSlot,
  TemplateSection,
  UpdateQuotationTemplateRequest,
} from "@/types";

export const SECTION_LABEL: Record<SectionKind, string> = {
  COVER: "Cover",
  INTRO: "Introduction",
  ABOUT: "About us",
  CLIENTS: "Our existing clients",
  SCOPE: "Scope of services",
  PRICING: "Costing and structure",
  PACKAGES: "Packages and plans",
  TERMS: "Proposed terms and conditions",
  RESPONSIBILITIES: "Client responsibilities",
  SIGNATURE: "Acceptance",
  CUSTOM: "Custom text",
};

/** What a section prints as its heading while its title is left empty. */
export const SECTION_DEFAULT_TITLE: Record<SectionKind, string> = {
  COVER: "",
  INTRO: "Introduction",
  ABOUT: "About us",
  CLIENTS: "Our Existing Clients",
  SCOPE: "Scope of Services",
  PRICING: "Costing and Structure",
  PACKAGES: "Packages and Plans",
  TERMS: "Proposed Terms and Conditions",
  RESPONSIBILITIES: "Client Responsibilities",
  SIGNATURE: "Acceptance",
  CUSTOM: "",
};

/** Sections whose text sits before a fixed part, so they take fewer blocks. */
const FIXED_PART_KINDS: SectionKind[] = ["PRICING", "PACKAGES", "CLIENTS", "SIGNATURE"];

export const sectionBlocksMax = (kind: SectionKind) =>
  FIXED_PART_KINDS.includes(kind)
    ? TEMPLATE_FIXED_SECTION_BLOCKS_MAX
    : TEMPLATE_BLOCKS_MAX;

export const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
export const PREFIX_PATTERN = /^[A-Z0-9]{1,10}$/;

export type SectionDraft = {
  id: string;
  kind: SectionKind;
  enabled: boolean;
  /** Null: the default title. "": no heading. */
  title: string | null;
  newPage: boolean;
  blocks: BlockDraft[];
  packageIds: string[];
};

export type TemplateForm = {
  name: string;
  description: string;
  numberPrefix: string;
  primaryColor: string;
  accentColor: string;
  pricingStyle: PricingStyle;
  images: Record<TemplateImageSlot, BrandImageRef | null>;
  submittedToLabel: string;
  serviceLabel: string;
  serviceTitle: string;
  contractPeriod: string;
  sections: SectionDraft[];
};

export function sectionToDraft(section: TemplateSection): SectionDraft {
  return {
    id: section.id,
    kind: section.kind,
    enabled: section.enabled,
    title: section.title,
    newPage: section.newPage,
    blocks: toDrafts(section.blocks),
    packageIds: [...section.packageIds],
  };
}

export function formFromTemplate(template: QuotationTemplateDetail): TemplateForm {
  return {
    name: template.name,
    description: template.description ?? "",
    numberPrefix: template.numberPrefix ?? "",
    primaryColor: template.primaryColor.toUpperCase(),
    accentColor: template.accentColor.toUpperCase(),
    pricingStyle: template.pricingStyle,
    images: { ...template.images },
    submittedToLabel: template.content.cover.submittedToLabel,
    serviceLabel: template.content.cover.serviceLabel,
    serviceTitle: template.content.defaults.serviceTitle ?? "",
    contractPeriod: template.content.defaults.contractPeriod ?? "",
    sections: template.content.sections.map(sectionToDraft),
  };
}

function cleanTitle(title: string | null): string | null {
  if (title === null || title === "") return title;
  const trimmed = title.trim();
  return trimmed === "" ? null : trimmed;
}

/** The content as it would be sent. */
export function contentFromForm(form: TemplateForm): TemplateContent {
  return {
    schema: 1,
    cover: {
      submittedToLabel: form.submittedToLabel.trim(),
      serviceLabel: form.serviceLabel.trim(),
    },
    defaults: {
      serviceTitle: form.serviceTitle.trim() || null,
      contractPeriod: form.contractPeriod.trim() || null,
    },
    sections: form.sections.map((section) => ({
      id: section.id,
      kind: section.kind,
      enabled: section.enabled,
      title: section.kind === "COVER" ? null : cleanTitle(section.title),
      newPage: section.newPage,
      blocks: section.kind === "COVER" ? [] : cleanBlocks(section.blocks),
      packageIds: section.kind === "PACKAGES" ? section.packageIds : [],
    })),
  };
}

const collapse = (text: string) => text.trim().replace(/\s+/g, " ");

/** Only what differs from the saved template; `content` whole when anything in it changed. */
export function changesFor(
  base: TemplateForm,
  form: TemplateForm,
): UpdateQuotationTemplateRequest {
  const changes: UpdateQuotationTemplateRequest = {};
  if (collapse(form.name) !== collapse(base.name)) changes.name = collapse(form.name);
  if (form.description.trim() !== base.description.trim())
    changes.description = form.description.trim() || null;
  if (form.numberPrefix.trim() !== base.numberPrefix.trim())
    changes.numberPrefix = form.numberPrefix.trim() || null;
  if (form.primaryColor.toUpperCase() !== base.primaryColor.toUpperCase())
    changes.primaryColor = form.primaryColor.toUpperCase();
  if (form.accentColor.toUpperCase() !== base.accentColor.toUpperCase())
    changes.accentColor = form.accentColor.toUpperCase();
  if (form.pricingStyle !== base.pricingStyle)
    changes.pricingStyle = form.pricingStyle;
  const images: Partial<Record<TemplateImageSlot, string | null>> = {};
  for (const slot of Object.keys(form.images) as TemplateImageSlot[]) {
    if ((form.images[slot]?.id ?? null) !== (base.images[slot]?.id ?? null))
      images[slot] = form.images[slot]?.id ?? null;
  }
  if (Object.keys(images).length > 0) changes.images = images;
  if (
    JSON.stringify(contentFromForm(form)) !== JSON.stringify(contentFromForm(base))
  )
    changes.content = contentFromForm(form);
  return changes;
}

/** What the preview sends: the form's current values, saved or not. */
export function imagesInput(form: TemplateForm) {
  const images: Partial<Record<TemplateImageSlot, string | null>> = {};
  for (const slot of Object.keys(form.images) as TemplateImageSlot[]) {
    images[slot] = form.images[slot]?.id ?? null;
  }
  return images;
}

export type SectionErrors = {
  title?: string;
  /** Keys as `checkBlocks` keys them. */
  blocks: Record<string, string>;
  packages?: string;
};

export type FormErrors = {
  /** name, description, numberPrefix, primaryColor, accentColor, submittedToLabel, serviceLabel, serviceTitle, contractPeriod, images.<slot> */
  fields: Record<string, string>;
  /** By section id. */
  sections: Record<string, SectionErrors>;
  /** Everything that has no field of its own. */
  general: string[];
};

export const NO_ERRORS: FormErrors = { fields: {}, sections: {}, general: [] };

export function hasFormErrors(errors: FormErrors): boolean {
  return (
    Object.keys(errors.fields).length > 0 ||
    Object.keys(errors.sections).length > 0 ||
    errors.general.length > 0
  );
}

const fewer = (max: number) => `Use ${max} characters or fewer`;

export function checkForm(form: TemplateForm): FormErrors {
  const errors: FormErrors = { fields: {}, sections: {}, general: [] };
  const name = collapse(form.name);
  if (!name) errors.fields.name = "Enter a name";
  else if (name.length > TEMPLATE_NAME_MAX_LENGTH)
    errors.fields.name = fewer(TEMPLATE_NAME_MAX_LENGTH);
  if (form.description.trim().length > TEMPLATE_DESCRIPTION_MAX_LENGTH)
    errors.fields.description = fewer(TEMPLATE_DESCRIPTION_MAX_LENGTH);
  const prefix = form.numberPrefix.trim();
  if (prefix && !PREFIX_PATTERN.test(prefix))
    errors.fields.numberPrefix = "Use up to 10 letters or digits";
  if (!COLOR_PATTERN.test(form.primaryColor.trim()))
    errors.fields.primaryColor = "Enter a colour like #1E9E4F";
  if (!COLOR_PATTERN.test(form.accentColor.trim()))
    errors.fields.accentColor = "Enter a colour like #1E9E4F";
  for (const key of ["submittedToLabel", "serviceLabel"] as const) {
    const text = form[key].trim();
    if (!text) errors.fields[key] = "Enter a label";
    else if (text.length > TEMPLATE_COVER_LABEL_MAX_LENGTH)
      errors.fields[key] = fewer(TEMPLATE_COVER_LABEL_MAX_LENGTH);
  }
  for (const key of ["serviceTitle", "contractPeriod"] as const) {
    if (form[key].trim().length > TEMPLATE_DEFAULT_FIELD_MAX_LENGTH)
      errors.fields[key] = fewer(TEMPLATE_DEFAULT_FIELD_MAX_LENGTH);
  }
  if (form.sections.length > TEMPLATE_SECTIONS_MAX)
    errors.general.push(`Use ${TEMPLATE_SECTIONS_MAX} sections or fewer`);
  for (const section of form.sections) {
    const found: SectionErrors = { blocks: {} };
    if (
      section.title !== null &&
      section.title.trim().length > TEMPLATE_SECTION_TITLE_MAX_LENGTH
    )
      found.title = fewer(TEMPLATE_SECTION_TITLE_MAX_LENGTH);
    if (section.kind !== "COVER") {
      const blocks = cleanBlocks(section.blocks);
      if (blocks.length > sectionBlocksMax(section.kind))
        found.blocks.limit = `Use ${sectionBlocksMax(section.kind)} blocks or fewer in this section`;
      Object.assign(found.blocks, checkBlocks(blocks));
    }
    if (section.packageIds.length > TEMPLATE_PACKAGES_MAX)
      found.packages = `Choose up to ${TEMPLATE_PACKAGES_MAX} packages`;
    if (
      found.title ||
      found.packages ||
      Object.keys(found.blocks).length > 0
    )
      errors.sections[section.id] = found;
  }
  if (!hasFormErrors(errors)) {
    const size = new TextEncoder().encode(
      JSON.stringify(contentFromForm(form)),
    ).length;
    if (size > TEMPLATE_CONTENT_MAX_BYTES)
      errors.general.push(
        "The template's text is too long. Shorten some sections and try again",
      );
  }
  return errors;
}

/** Sections in a template that are not Custom: each kind once. */
export function customSectionCount(sections: { kind: SectionKind }[]): number {
  return sections.filter((section) => section.kind === "CUSTOM").length;
}

export const canAddCustomSection = (sections: { kind: SectionKind }[]) =>
  sections.length < TEMPLATE_SECTIONS_MAX &&
  customSectionCount(sections) < TEMPLATE_CUSTOM_SECTIONS_MAX;

export function newCustomSection(): SectionDraft {
  return {
    id: crypto.randomUUID(),
    kind: "CUSTOM",
    enabled: true,
    title: "New section",
    newPage: false,
    blocks: [],
    packageIds: [],
  };
}

const IMAGE_SLOT_NAMES: TemplateImageSlot[] = [
  "cover",
  "watermark",
  "clientLogos",
  "footerStrip",
  "qrCode",
];

/** Puts the server's field errors (by path) where the form shows them. */
export function placeServerErrors(
  fieldErrors: Record<string, string[]>,
  sections: { id: string }[],
): FormErrors {
  const placed: FormErrors = { fields: {}, sections: {}, general: [] };
  for (const [path, messages] of Object.entries(fieldErrors)) {
    const message = messages[0];
    if (!message) continue;
    const sectionMatch = /^content\.sections\[(\d+)\](.*)$/.exec(path);
    if (sectionMatch) {
      const section = sections[Number(sectionMatch[1])];
      if (!section) {
        placed.general.push(message);
        continue;
      }
      const entry = (placed.sections[section.id] ??= { blocks: {} });
      const rest = sectionMatch[2];
      if (rest === ".title") entry.title = message;
      else if (rest.startsWith(".packageIds")) entry.packages = message;
      else {
        const key = blockKeyFromServerPath(`blocks${rest.replace(/^\.blocks/, "")}`);
        entry.blocks[key ?? rest] = message;
      }
      continue;
    }
    const cover = /^content\.cover\.(submittedToLabel|serviceLabel)$/.exec(path);
    if (cover) {
      placed.fields[cover[1]] = message;
      continue;
    }
    const defaults = /^content\.defaults\.(serviceTitle|contractPeriod)$/.exec(path);
    if (defaults) {
      placed.fields[defaults[1]] = message;
      continue;
    }
    const image = /^images\.(\w+)$/.exec(path);
    if (image && (IMAGE_SLOT_NAMES as string[]).includes(image[1])) {
      placed.fields[`images.${image[1]}`] = message;
      continue;
    }
    if (
      ["name", "description", "numberPrefix", "primaryColor", "accentColor", "pricingStyle"].includes(
        path,
      )
    ) {
      placed.fields[path] = message;
      continue;
    }
    placed.general.push(message);
  }
  return placed;
}
