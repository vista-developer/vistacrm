"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { TagBadge } from "@/components/common/TagBadge";
import { isUnused, usagePhrase } from "@/components/tags/tag-usage";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  useListTagOptionsQuery,
  useMergeTagMutation,
} from "@/store/api/tagsApi";
import { isApiError } from "@/lib/api-error";
import type { ManagedTag, TagOption } from "@/types";

/**
 * Merge `tag` (a snapshot taken when the dialog opened) into another tag. Stays mounted and is
 * driven by `open`; the content is keyed by `session`. It cannot be dismissed while saving.
 */
export function MergeTagDialog({
  open,
  session,
  tag,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  tag: ManagedTag | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <DialogContent showCloseButton={!busy}>
        {tag ? (
          <MergeForm
            key={session}
            tag={tag}
            onClose={onClose}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function MergeForm({
  tag,
  onClose,
  onBusyChange,
}: {
  tag: ManagedTag;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [mergeTag] = useMergeTagMutation();
  const [target, setTarget] = useState<TagOption | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function confirm() {
    if (!target) {
      setTargetError("Choose the tag to merge into");
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    onBusyChange(true);
    setTargetError(null);
    setFormError(null);
    try {
      await mergeTag({ id: tag.id, targetId: target.id }).unwrap();
      toast.success(`${tag.name} merged into ${target.name}`);
      onClose();
    } catch (err) {
      if (!isApiError(err)) {
        setFormError("Something went wrong. Try again.");
      } else if (err.status === 404) {
        toast.error("This tag no longer exists.");
        onClose();
      } else if (err.fieldErrors?.targetId?.length) {
        setTargetError(err.fieldErrors.targetId.join(". "));
        // The chosen tag is gone; make the person choose again.
        setTarget(null);
      } else {
        setFormError(err.message);
      }
    } finally {
      submitting.current = false;
      setSaving(false);
      onBusyChange(false);
    }
  }

  const usage = usagePhrase(tag.usage);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Merge {tag.name} into another tag</DialogTitle>
        <DialogDescription>
          {isUnused(tag.usage)
            ? `${tag.name} is not on any company, contact, lead or deal. It will be deleted. This cannot be undone.`
            : `${tag.name} is on ${usage}, archived ones included. They will get the tag you choose, and ${tag.name} will be deleted. This cannot be undone.`}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <div aria-live="polite">
          {formError ? (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <Field data-invalid={targetError ? true : undefined}>
          <FieldLabel htmlFor="merge-target">Merge into</FieldLabel>
          <MergeTargetSelect
            id="merge-target"
            excludeId={tag.id}
            value={target}
            disabled={saving}
            invalid={Boolean(targetError)}
            onChange={(next) => {
              setTarget(next);
              setTargetError(null);
            }}
          />
          {targetError ? (
            <FieldError role="alert">{targetError}</FieldError>
          ) : null}
        </Field>
      </div>
      <DialogFooter className="mt-2">
        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
          disabled={saving}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={() => void confirm()}
          disabled={saving || !target}
        >
          {saving
            ? "Merging…"
            : target
              ? `Merge ${tag.name} into ${target.name}`
              : "Merge"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Single tag picker with server search over the tag options, leaving the merged tag out. */
function MergeTargetSelect({
  id,
  excludeId,
  value,
  onChange,
  disabled,
  invalid,
}: {
  id: string;
  excludeId: string;
  value: TagOption | null;
  onChange: (next: TagOption | null) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const [search, setSearch] = useState("");
  const typed = search.trim();
  const debounced = useDebouncedValue(typed, 300);
  const { data, currentData, isFetching } = useListTagOptionsQuery({
    search: debounced || undefined,
    limit: 20,
  });
  const settled =
    debounced === typed && !isFetching && currentData !== undefined;

  const items = useMemo(() => {
    const list = (data?.items ?? []).filter((t) => t.id !== excludeId);
    if (value && !list.some((t) => t.id === value.id)) list.unshift(value);
    return list;
  }, [data, excludeId, value]);

  return (
    <Combobox<TagOption>
      items={items}
      value={value}
      filter={null}
      disabled={disabled}
      itemToStringLabel={(t) => t.name}
      isItemEqualToValue={(a, b) => a.id === b.id}
      onValueChange={(next) => onChange(next ?? null)}
      onInputValueChange={(text, details) => {
        if (details.reason === "input-change") setSearch(text);
        if (
          details.reason === "input-clear" ||
          details.reason === "clear-press"
        ) {
          setSearch("");
        }
      }}
    >
      <ComboboxInput
        id={id}
        placeholder="Search tags"
        showClear={value !== null}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
      />
      <ComboboxContent>
        <ComboboxEmpty>{settled ? "No tags found." : "Searching…"}</ComboboxEmpty>
        <ComboboxList>
          {(option: TagOption) => (
            <ComboboxItem key={option.id} value={option}>
              <TagBadge tag={option} className="max-w-full" />
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
