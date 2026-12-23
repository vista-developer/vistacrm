"use client";

import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { FieldSet } from "@/components/ui/field";
import { usePermission } from "@/hooks/usePermission";
import { REMINDER_SERVICE_FILTER_MAX } from "@/lib/reminders";
import { useListServicesQuery } from "@/store/api/catalogApi";

/**
 * "Only for": limits a service reminder to some catalog services. Empty means every service.
 * Readers without the catalog see only a count, since the service names are not theirs to list.
 * The caller owns `value`, the error text and the focus (`id` goes on the field's wrapper).
 */
export function ServiceFilterField({
  id,
  value,
  onChange,
  disabled,
  error,
}: {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  /** Shown under the field with `role="alert"`. */
  error?: string;
}) {
  const canReadCatalog = usePermission("CATALOG", "view");
  const { data, isError } = useListServicesQuery(undefined, {
    skip: !canReadCatalog,
  });
  const services = data?.items ?? [];
  const errorId = `${id}-error`;

  if (!canReadCatalog) {
    return (
      <div className="grid gap-1.5">
        <p className="text-sm font-medium">Only for</p>
        <p className="text-sm text-muted-foreground">
          {value.length === 0
            ? "All services"
            : `${value.length} ${value.length === 1 ? "service" : "services"}`}
        </p>
        {error ? (
          <p id={errorId} role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <FieldSet
      id={id}
      tabIndex={-1}
      disabled={disabled}
      className="min-w-0 gap-1.5 outline-none"
    >
      <MultiFilterSelect
        label="Only for"
        allLabel="All services"
        max={REMINDER_SERVICE_FILTER_MAX}
        options={services
          .filter((service) => !service.archivedAt || value.includes(service.id))
          .map((service) => ({ value: service.id, label: service.name }))}
        selected={value}
        nameOf={(serviceId) =>
          services.find((service) => service.id === serviceId)?.name ??
          "Selected service"
        }
        onToggle={(serviceId, on) =>
          onChange(
            on
              ? [...value, serviceId]
              : value.filter((existing) => existing !== serviceId),
          )
        }
        onClear={() => onChange([])}
      />
      <p className="text-sm text-muted-foreground">
        Leave as All services to remind about every service.
      </p>
      {isError ? (
        <p role="alert" className="text-sm text-destructive">
          Services could not be loaded. Close this and try again.
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </FieldSet>
  );
}
