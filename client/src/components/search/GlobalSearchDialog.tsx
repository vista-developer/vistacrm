"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { SearchResultRow } from "@/components/search/SearchResultRow";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  SEARCH_DEBOUNCE_MS,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
} from "@/lib/constants";
import {
  SEARCH_KIND_LABEL,
  searchHitHref,
  searchSeeAllHref,
} from "@/lib/search";
import { useSearchQuery } from "@/store/api/searchApi";

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

function SearchBody({ onNavigate }: { onNavigate: (href: string) => void }) {
  const [text, setText] = useState("");
  const trimmed = text.trim();
  const debounced = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS);
  const ready = debounced.length >= SEARCH_MIN_LENGTH;
  const { data, isFetching, isError, refetch } = useSearchQuery(
    { q: debounced },
    { skip: !ready },
  );

  const showHint = trimmed.length < SEARCH_MIN_LENGTH;
  const groups = data?.groups ?? [];
  const hasHits = groups.some((g) => g.items.length > 0);
  // Previous results stay while the next query loads; skeleton only when there is nothing yet.
  const showSkeleton = !showHint && !isError && isFetching && !data;
  const noView = !showHint && !isError && !isFetching && !!data && groups.length === 0;
  const noHits =
    !showHint && !isError && !isFetching && !!data && groups.length > 0 && !hasHits;

  return (
    <Command
      shouldFilter={false}
      loop
      label="Search"
      className="h-full min-h-0 rounded-none bg-popover p-2 max-md:[&_[data-slot=input-group]]:h-11 md:[&_[data-slot=input-group]]:h-10"
    >
      <CommandInput
        value={text}
        onValueChange={setText}
        maxLength={SEARCH_MAX_LENGTH}
        placeholder="Search leads, companies, contacts, deals, quotations…"
        aria-label="Search"
      />
      {showHint ? <Hint>Type at least 2 characters</Hint> : null}

      {showSkeleton ? (
        <div className="flex flex-col gap-2 p-2" aria-busy="true">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : null}

      {!showHint && isError ? (
        <div className="p-2">
          <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>Search failed. Try again.</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-md:h-11"
                onClick={() => refetch()}
              >
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {noView ? <Hint>You have no records to search.</Hint> : null}

      <CommandList className="mt-1 max-h-[min(28rem,60svh)] max-md:max-h-none max-md:min-h-0 max-md:flex-1">
        {noHits ? (
          <CommandEmpty>
            <span className="text-muted-foreground">
              No matches for “{data.q}”
            </span>
          </CommandEmpty>
        ) : null}

        {!showHint && !isError
          ? groups
              .filter((g) => g.items.length > 0)
              .map((group) => (
                <CommandGroup
                  key={group.kind}
                  heading={SEARCH_KIND_LABEL[group.kind]}
                >
                  {group.items.map((hit) => (
                    <CommandItem
                      key={`${hit.kind}-${hit.id}`}
                      value={`${hit.kind}-${hit.id}`}
                      onSelect={() => onNavigate(searchHitHref(hit))}
                      className="gap-3 max-md:min-h-11"
                    >
                      <SearchResultRow hit={hit} />
                    </CommandItem>
                  ))}
                  {group.more ? (
                    <CommandItem
                      value={`${group.kind}-see-all`}
                      onSelect={() =>
                        onNavigate(searchSeeAllHref(group.kind, data?.q ?? debounced))
                      }
                      className="gap-3 text-muted-foreground max-md:min-h-11"
                    >
                      <span className="flex-1">
                        See all in {SEARCH_KIND_LABEL[group.kind]}
                      </span>
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    </CommandItem>
                  ) : null}
                </CommandGroup>
              ))
          : null}
      </CommandList>
    </Command>
  );
}

/** The search dialog. The body mounts only while open, so the box is empty each time it opens. */
export function GlobalSearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();

  function go(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[10%] translate-y-0 gap-0 overflow-hidden p-0 max-md:inset-0 max-md:h-svh max-md:max-w-none sm:max-md:max-w-none md:max-w-xl max-md:grid-rows-[1fr_auto] max-md:content-stretch max-md:translate-x-0 max-md:rounded-none rtl:max-md:translate-x-0"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">
          Find leads, contacts, companies, deals, quotations and proformas.
        </DialogDescription>
        {open ? <SearchBody onNavigate={go} /> : null}
        <div className="flex justify-end border-t px-4 py-2 md:hidden">
          <Button type="button" variant="ghost" className="h-11" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
