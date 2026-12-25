"use client";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CAPABILITIES,
  MATRIX_HIDDEN_MODULES,
  MODULE_GROUPS,
  PERMISSION_MODULE_META,
  SCOPES,
  SCOPE_LABELS,
  COMPANY_ONLY_ACTIONS,
  isCompanyOnlyModule,
} from "@/lib/permission-modules";
import type {
  PermissionAction,
  PermissionModule,
  PermissionScope,
  RolePermissionEntry,
} from "@/types";

const SCOPE_ITEMS = SCOPES.map((value) => ({
  value,
  label: SCOPE_LABELS[value],
}));

function isScope(value: unknown): value is PermissionScope {
  return value === "OWN" || value === "TEAM" || value === "COMPANY";
}

/** Modules whose records carry files (feature 16). */
const FILE_MODULES: PermissionModule[] = [
  "LEADS",
  "ACCOUNTS",
  "CONTACTS",
  "DEALS",
];

export function PermissionMatrixTable({
  value,
  onChange,
  disabled,
}: {
  value: RolePermissionEntry[];
  onChange: (next: RolePermissionEntry[]) => void;
  disabled: boolean;
}) {
  function update(
    index: number,
    patch: (e: RolePermissionEntry) => RolePermissionEntry,
  ) {
    onChange(value.map((entry, i) => (i === index ? patch(entry) : entry)));
  }

  function toggle(index: number, action: PermissionAction, checked: boolean) {
    update(index, (entry) => {
      if (action === "view" && !checked) {
        // View rule: no View means no other action.
        return {
          ...entry,
          view: false,
          create: false,
          edit: false,
          delete: false,
          import: false,
          export: false,
          assign: false,
          send: false,
          configure: false,
        };
      }
      return {
        ...entry,
        [action]: checked,
        ...(checked ? { view: true } : {}),
      };
    });
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="sticky start-0 z-10 min-w-48 bg-card">
            Module
          </TableHead>
          <TableHead className="min-w-32">Scope</TableHead>
          {CAPABILITIES.map((c) => (
            <TableHead key={c.action} className="text-center">
              {c.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {MODULE_GROUPS.map((group) => {
          const rows = value
            .map((entry, index) => ({ entry, index }))
            .filter(
              ({ entry }) =>
                !MATRIX_HIDDEN_MODULES.includes(entry.module) &&
                PERMISSION_MODULE_META[entry.module].group === group,
            );
          if (rows.length === 0) return null;
          return [
            <TableRow key={`group-${group}`} className="hover:bg-transparent">
              <TableCell
                colSpan={2 + CAPABILITIES.length}
                className="bg-muted/50 text-xs font-medium text-muted-foreground"
              >
                {group}
              </TableCell>
            </TableRow>,
            ...rows.map(({ entry, index }) => {
              const meta = PERMISSION_MODULE_META[entry.module];
              const viewOnly = isCompanyOnlyModule(entry.module);
              const allowedActions = COMPANY_ONLY_ACTIONS[entry.module];
              return (
                <TableRow key={entry.module}>
                  <TableCell className="sticky start-0 z-10 bg-card whitespace-normal">
                    <div className="font-medium">{meta.label}</div>
                    <div className="text-xs text-muted-foreground">
                      {meta.description}
                    </div>
                    {FILE_MODULES.includes(entry.module) && (
                      <div className="text-xs text-muted-foreground">
                        Includes the files on these records. Delete is needed to
                        remove a file.
                      </div>
                    )}
                    {viewOnly && (
                      <div className="text-xs text-muted-foreground">
                        {allowedActions?.includes("configure")
                          ? "Can be viewed and configured, for the whole company."
                          : "Can only be viewed, by the whole company."}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {viewOnly ? (
                      <span className="text-sm text-muted-foreground">
                        Whole company
                      </span>
                    ) : (
                    <Select
                      value={entry.scope}
                      items={SCOPE_ITEMS}
                      disabled={disabled || !entry.view}
                      onValueChange={(next) => {
                        if (isScope(next))
                          update(index, (e) => ({ ...e, scope: next }));
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        className="w-28"
                        aria-label={`${meta.label} data scope`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SCOPE_ITEMS.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    )}
                  </TableCell>
                  {CAPABILITIES.map((c) => (
                    <TableCell key={c.action} className="text-center">
                      <Checkbox
                        checked={entry[c.action]}
                        disabled={
                          disabled ||
                          (allowedActions !== undefined &&
                            !allowedActions.includes(c.action))
                        }
                        aria-label={`${meta.label} – ${c.label}`}
                        onCheckedChange={(checked) =>
                          toggle(index, c.action, checked === true)
                        }
                      />
                    </TableCell>
                  ))}
                </TableRow>
              );
            }),
          ];
        })}
      </TableBody>
    </Table>
  );
}
