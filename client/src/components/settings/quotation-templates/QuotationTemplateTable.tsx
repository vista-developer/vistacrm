"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { SortHead } from "@/components/common/SortHead";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useInstantDay } from "@/hooks/useInstantDay";
import type { QuotationTemplateListItem, QuotationTemplateSort } from "@/types";

const HEAD = "h-10 text-xs font-medium text-muted-foreground";
const SORT_HEAD = "md:static md:bg-transparent";

export type TemplateRowActions = {
  onDuplicate: (template: QuotationTemplateListItem) => void;
  onMakeDefault: (template: QuotationTemplateListItem) => void;
  onArchive: (template: QuotationTemplateListItem) => void;
  onUnarchive: (template: QuotationTemplateListItem) => void;
};

/**
 * The templates of Settings > Quotation templates, in dense rows: name (a link to the editor) with
 * a Default badge and the description, sections on, quotations made, last change, and a row menu.
 * It scrolls sideways on a phone. Menu items follow what the template allows: the default cannot be
 * archived, an archived template cannot be made the default.
 */
export function QuotationTemplateTable({
  templates,
  sort,
  onSort,
  busy,
  ...actions
}: {
  templates: QuotationTemplateListItem[];
  sort: QuotationTemplateSort;
  onSort: (next: QuotationTemplateSort) => void;
  busy: boolean;
} & TemplateRowActions) {
  const dayOf = useInstantDay();
  return (
    <Table aria-label="Quotation templates">
      <TableHeader>
        <TableRow className="border-border/60 hover:bg-transparent">
          <SortHead
            label="Name"
            sortKey="name"
            sort={sort}
            onSort={onSort}
            className={SORT_HEAD}
          />
          <TableHead className={`${HEAD} text-end`}>Sections on</TableHead>
          <TableHead className={`${HEAD} text-end`}>Used on</TableHead>
          <SortHead
            label="Updated"
            sortKey="updatedAt"
            sort={sort}
            onSort={onSort}
            className={SORT_HEAD}
          />
          <TableHead className="w-px">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {templates.map((template) => (
          <TableRow key={template.id} className="border-border/60 align-top">
            <TableCell className="min-w-56 py-3 whitespace-normal">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/settings/quotation-templates/${template.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {template.name}
                </Link>
                {template.isDefault ? <Badge variant="secondary">Default</Badge> : null}
                {template.archived ? <Badge variant="outline">Archived</Badge> : null}
              </div>
              {template.description ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {template.description}
                </p>
              ) : null}
            </TableCell>
            <TableCell className="py-3 text-end tabular-nums">
              {template.enabledSections}
            </TableCell>
            <TableCell className="py-3 text-end whitespace-nowrap tabular-nums">
              {template.usage.quotations}{" "}
              {template.usage.quotations === 1 ? "quotation" : "quotations"}
            </TableCell>
            <TableCell className="py-3 whitespace-nowrap">
              <time dateTime={template.updatedAt}>{dayOf(template.updatedAt)}</time>
            </TableCell>
            <TableCell className="py-3">
              <RowMenu template={template} busy={busy} {...actions} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function RowMenu({
  template,
  busy,
  onDuplicate,
  onMakeDefault,
  onArchive,
  onUnarchive,
}: {
  template: QuotationTemplateListItem;
  busy: boolean;
} & TemplateRowActions) {
  const canMakeDefault = !template.archived && !template.isDefault;
  const canArchive = !template.archived && !template.isDefault;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${template.name}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuItem
            render={<Link href={`/settings/quotation-templates/${template.id}`} />}
          >
            {template.archived ? "View" : "Edit"}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={busy} onClick={() => onDuplicate(template)}>
            Duplicate
          </DropdownMenuItem>
          {canMakeDefault ? (
            <DropdownMenuItem disabled={busy} onClick={() => onMakeDefault(template)}>
              Make default
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
        {canArchive || template.archived ? <DropdownMenuSeparator /> : null}
        <DropdownMenuGroup>
          {canArchive ? (
            <DropdownMenuItem
              variant="destructive"
              disabled={busy}
              onClick={() => onArchive(template)}
            >
              Archive
            </DropdownMenuItem>
          ) : null}
          {template.archived ? (
            <DropdownMenuItem disabled={busy} onClick={() => onUnarchive(template)}>
              Unarchive
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
