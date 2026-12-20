"use client";

import { useState, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { RichBlocksEditor } from "@/components/documents/RichBlocksEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  QUOTATION_DOCUMENT_BLOCKS_MAX,
  QUOTATION_DOCUMENT_FIELD_MAX_LENGTH,
} from "@/lib/constants";
import type { BlockDraft } from "@/lib/document-blocks";
import type { DocumentBlocks, DocumentSection } from "@/lib/quotation-draft";
import { cn } from "@/lib/utils";
import type { QuotationDocument } from "@/types";

const SECTION_LABEL: Record<DocumentSection, string> = {
  intro: "Introduction",
  scope: "Scope",
  terms: "Terms",
};

export type DocumentErrors = {
  serviceTitle?: string;
  contractPeriod?: string;
  /** A message about a whole section ("This quotation's template has no Terms section"). */
  sections: Partial<Record<DocumentSection, string>>;
  /** Block messages per section, keyed as `checkBlocks` keys them. */
  blocks: Record<DocumentSection, Record<string, string>>;
};

export const NO_DOCUMENT_ERRORS: DocumentErrors = {
  sections: {},
  blocks: { intro: {}, scope: {}, terms: {} },
};

/**
 * The Document group of the quotation editor: which template the draft uses (with Change
 * template), the service title and contract period, and the introduction, scope and terms as block
 * editors. A text shows only when the template has that section switched on; each is in a
 * collapsible that starts closed except Terms. Everything here belongs to this quotation only.
 */
export function QuotationDocumentFields({
  uid,
  document,
  canChangeTemplate,
  onChangeTemplate,
  serviceTitle,
  contractPeriod,
  onServiceTitle,
  onContractPeriod,
  blocks,
  onBlocks,
  errors,
  disabled,
}: {
  uid: string;
  document: QuotationDocument;
  canChangeTemplate: boolean;
  onChangeTemplate: () => void;
  serviceTitle: string;
  contractPeriod: string;
  onServiceTitle: (value: string) => void;
  onContractPeriod: (value: string) => void;
  blocks: DocumentBlocks;
  onBlocks: (section: DocumentSection, next: BlockDraft[]) => void;
  errors: DocumentErrors;
  disabled: boolean;
}) {
  return (
    <section aria-labelledby={`${uid}-document`} className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${uid}-document`} className="text-sm font-medium">
          Document
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Template:</span>
          <span className="font-medium">{document.template.name}</span>
          {document.template.archived ? (
            <Badge variant="outline">Archived</Badge>
          ) : null}
          {canChangeTemplate ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={onChangeTemplate}
            >
              Change template
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${uid}-serviceTitle`}>Service title</Label>
          <Input
            id={`${uid}-serviceTitle`}
            value={serviceTitle}
            maxLength={QUOTATION_DOCUMENT_FIELD_MAX_LENGTH}
            disabled={disabled}
            aria-invalid={errors.serviceTitle ? true : undefined}
            aria-describedby={errors.serviceTitle ? `${uid}-serviceTitle-error` : undefined}
            onChange={(e) => onServiceTitle(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Printed on the cover after “Service”.
          </p>
          {errors.serviceTitle ? (
            <p id={`${uid}-serviceTitle-error`} role="alert" className="text-sm text-destructive">
              {errors.serviceTitle}
            </p>
          ) : null}
        </div>
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${uid}-contractPeriod`}>Contract period</Label>
          <Input
            id={`${uid}-contractPeriod`}
            value={contractPeriod}
            placeholder="12 months from 1 January 2027"
            maxLength={QUOTATION_DOCUMENT_FIELD_MAX_LENGTH}
            disabled={disabled}
            aria-invalid={errors.contractPeriod ? true : undefined}
            aria-describedby={errors.contractPeriod ? `${uid}-contractPeriod-error` : undefined}
            onChange={(e) => onContractPeriod(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Fills {"{contractPeriod}"} in the texts.
          </p>
          {errors.contractPeriod ? (
            <p id={`${uid}-contractPeriod-error`} role="alert" className="text-sm text-destructive">
              {errors.contractPeriod}
            </p>
          ) : null}
        </div>
      </div>

      {(["intro", "scope", "terms"] as const).map((section) => {
        const value = blocks[section];
        if (!value) return null;
        const sectionErrors = errors.blocks[section];
        return (
          <TextSection
            key={section}
            label={SECTION_LABEL[section]}
            defaultOpen={
              section === "terms" ||
              Boolean(errors.sections[section]) ||
              Object.keys(sectionErrors).length > 0
            }
            forceOpen={
              Boolean(errors.sections[section]) ||
              Object.keys(sectionErrors).length > 0
            }
            message={errors.sections[section]}
          >
            <RichBlocksEditor
              label={SECTION_LABEL[section]}
              value={value}
              maxBlocks={QUOTATION_DOCUMENT_BLOCKS_MAX}
              errors={sectionErrors}
              disabled={disabled}
              onChange={(next) => onBlocks(section, next)}
            />
          </TextSection>
        );
      })}
    </section>
  );
}

function TextSection({
  label,
  defaultOpen,
  forceOpen,
  message,
  children,
}: {
  label: string;
  defaultOpen: boolean;
  /** An error opens the section so the message is in view. */
  forceOpen: boolean;
  message?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const shown = open || forceOpen;
  return (
    <Collapsible open={shown} onOpenChange={setOpen} className="rounded-md border">
      <CollapsibleTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className="h-11 w-full justify-between rounded-md px-3"
          />
        }
      >
        <span className="font-medium">{label}</span>
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          strokeWidth={2}
          className={cn(shown && "rotate-180")}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid gap-3 border-t p-3">
          {message ? (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          ) : null}
          {children}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
