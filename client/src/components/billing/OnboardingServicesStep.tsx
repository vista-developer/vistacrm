"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { OptionSelect } from "@/components/common/OptionSelect";
import { ClientServiceAssigneeSelect } from "@/components/services/ClientServiceAssigneeSelect";
import type { ServiceRow } from "@/components/billing/onboarding-state";
import { usePermission } from "@/hooks/usePermission";
import { BILLING_INTERVAL_LABEL, BILLING_INTERVALS } from "@/lib/deals";
import { useCatalogOptionsQuery } from "@/store/api/catalogApi";
import type { BillingInterval } from "@/types";

const NONE = "none";
const FREQUENCY_OPTIONS = BILLING_INTERVALS.map((value) => ({
  value,
  label: BILLING_INTERVAL_LABEL[value],
}));

/**
 * Step 3: the services, ticked from the quotation. Each ticked service has how often it is done and
 * an optional person. Any active catalog service can be added.
 */
export function OnboardingServicesStep({
  rows,
  onChange,
  fallbackFrequency,
  error,
  disabled,
}: {
  rows: ServiceRow[];
  onChange: (next: ServiceRow[]) => void;
  /** Used for an added service that has no default frequency. */
  fallbackFrequency: BillingInterval;
  error?: string;
  disabled?: boolean;
}) {
  const canViewCatalog = usePermission("CATALOG", "view");
  const canAssign = usePermission("CLIENT_SERVICES", "assign");
  const catalog = useCatalogOptionsQuery(undefined, { skip: !canViewCatalog });
  const addable = (catalog.data?.services ?? []).filter(
    (s) => !rows.some((r) => r.serviceId === s.id),
  );

  function patch(serviceId: string, change: Partial<ServiceRow>) {
    onChange(
      rows.map((r) => (r.serviceId === serviceId ? { ...r, ...change } : r)),
    );
  }

  return (
    <div className="grid gap-5">
      <p className="text-sm text-muted-foreground">
        Tick the services this client buys. How often a service is done is
        separate from how often it is billed.
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No services yet. You can add services later.
        </p>
      ) : (
        <ul className="grid gap-4">
          {rows.map((row) => {
            const id = `onboarding-service-${row.serviceId}`;
            return (
              <li key={row.serviceId} className="grid gap-3">
                <div className="flex items-start gap-3">
                  <Checkbox
                    id={id}
                    checked={row.checked}
                    disabled={disabled}
                    onCheckedChange={(checked) =>
                      patch(row.serviceId, { checked: checked === true })
                    }
                  />
                  <label htmlFor={id} className="grid min-w-0 gap-0.5 text-sm">
                    <span className="font-medium wrap-anywhere">
                      {row.name}
                    </span>
                    {row.fromPackage ? (
                      <span className="text-xs text-muted-foreground">
                        From package {row.fromPackage}
                      </span>
                    ) : null}
                  </label>
                </div>
                {row.checked ? (
                  <div className="grid gap-3 ps-7 sm:grid-cols-2">
                    <Field className="gap-1.5">
                      <FieldLabel htmlFor={`${id}-frequency`}>
                        How often
                      </FieldLabel>
                      <OptionSelect
                        id={`${id}-frequency`}
                        value={row.frequency}
                        options={FREQUENCY_OPTIONS}
                        disabled={disabled}
                        onChange={(value) =>
                          patch(row.serviceId, {
                            frequency: value as BillingInterval,
                          })
                        }
                      />
                    </Field>
                    {canAssign ? (
                      <Field className="gap-1.5">
                        <FieldLabel htmlFor={`${id}-assignee`}>
                          Who does it (optional)
                        </FieldLabel>
                        <ClientServiceAssigneeSelect
                          id={`${id}-assignee`}
                          value={row.assignee}
                          disabled={disabled}
                          onChange={(next) =>
                            patch(row.serviceId, { assignee: next })
                          }
                        />
                        <p className="text-xs text-muted-foreground">
                          Work is planned only for services with someone
                          assigned.
                        </p>
                      </Field>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canViewCatalog ? (
        <Field className="gap-1.5 sm:max-w-sm">
          <FieldLabel htmlFor="onboarding-add-service">
            Add a service
          </FieldLabel>
          <OptionSelect
            id="onboarding-add-service"
            value={NONE}
            disabled={disabled || catalog.isLoading || addable.length === 0}
            options={[
              {
                value: NONE,
                label: catalog.isError
                  ? "Services could not be loaded"
                  : addable.length === 0
                    ? "No more services to add"
                    : "Choose a service",
              },
              ...addable.map((s) => ({ value: s.id, label: s.name })),
            ]}
            onChange={(value) => {
              const found = addable.find((s) => s.id === value);
              if (!found) return;
              onChange([
                ...rows,
                {
                  serviceId: found.id,
                  name: found.name,
                  frequency: found.defaultFrequency ?? fallbackFrequency,
                  fromPackage: null,
                  checked: true,
                  assignee: null,
                },
              ]);
            }}
          />
        </Field>
      ) : null}
      <div aria-live="polite">
        {error ? <FieldError role="alert">{error}</FieldError> : null}
      </div>
    </div>
  );
}
