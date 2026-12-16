"use client";

import { useCallback, useState } from "react";
import { useListAccountOptionsQuery } from "@/store/api/accountsApi";
import { useListOwnerOptionsQuery } from "@/store/api/usersApi";
import { useListTagOptionsQuery } from "@/store/api/tagsApi";
import type { PermissionModule, TagRef, UserRef } from "@/types";

export const FILTER_OPTIONS_LIMIT = 50;

export type FilterNameKind = "owner" | "tag" | "company";
type Picked = Record<FilterNameKind, Record<string, string>>;

/**
 * Display names for the chosen owner, tag and company filter values, also after a reload with ids
 * in the URL. One shared order for every list: picked in this session (kept for every chosen
 * value), then the loaded options, then the rows on screen, then a generic label.
 * `pick` records the label of a value the user just ticked.
 */
export function useSelectedFilterNames({
  module,
  owners,
  tags,
  companies = [],
  canLookupCompanies = false,
  myId,
  rows,
}: {
  module: PermissionModule;
  owners: string[];
  tags: string[];
  /** Chosen company ids (without the "no company" value). */
  companies?: string[];
  canLookupCompanies?: boolean;
  myId: string | undefined;
  rows: {
    owner: UserRef;
    tags: TagRef[];
    account?: { id: string; name: string } | null;
  }[];
}) {
  const [picked, setPicked] = useState<Picked>({
    owner: {},
    tag: {},
    company: {},
  });
  const pick = useCallback(
    (kind: FilterNameKind, id: string, name: string) =>
      setPicked((prev) =>
        prev[kind][id] === name
          ? prev
          : { ...prev, [kind]: { ...prev[kind], [id]: name } },
      ),
    [],
  );

  const { data: ownerOptions } = useListOwnerOptionsQuery(
    { module, limit: FILTER_OPTIONS_LIMIT },
    { skip: !owners.some((id) => id !== myId && !picked.owner[id]) },
  );
  const { data: tagOptions } = useListTagOptionsQuery(
    { limit: FILTER_OPTIONS_LIMIT },
    { skip: !tags.some((id) => !picked.tag[id]) },
  );
  const { data: accountOptions } = useListAccountOptionsQuery(
    { limit: FILTER_OPTIONS_LIMIT },
    {
      skip: !canLookupCompanies || !companies.some((id) => !picked.company[id]),
    },
  );

  const ownerName = (id: string): string =>
    picked.owner[id] ??
    (id === myId ? "Me" : undefined) ??
    ownerOptions?.items.find((o) => o.id === id)?.name ??
    rows.find((r) => r.owner.id === id)?.owner.name ??
    "Selected person";

  const tagName = (id: string): string =>
    picked.tag[id] ??
    tagOptions?.items.find((t) => t.id === id)?.name ??
    rows.flatMap((r) => r.tags).find((t) => t.id === id)?.name ??
    "Selected tag";

  const companyName = (id: string): string =>
    picked.company[id] ??
    accountOptions?.items.find((a) => a.id === id)?.name ??
    rows.find((r) => r.account?.id === id)?.account?.name ??
    "Selected company";

  return { ownerName, tagName, companyName, pick };
}
