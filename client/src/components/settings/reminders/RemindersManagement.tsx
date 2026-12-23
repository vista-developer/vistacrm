"use client";

import { Fragment, useEffect, useId, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { SettingRow } from "@/components/common/SettingRow";
import { ClientReminderDialog } from "@/components/settings/reminders/ClientReminderDialog";
import { DeleteReminderRuleDialog } from "@/components/settings/reminders/DeleteReminderRuleDialog";
import { ReminderRuleDialog } from "@/components/settings/reminders/ReminderRuleDialog";
import { ReminderRuleRow } from "@/components/settings/reminders/ReminderRuleRow";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { usePermission } from "@/hooks/usePermission";
import { isApiError } from "@/lib/api-error";
import {
  REMINDER_SUBJECT_FACTS,
  REMINDER_SUBJECTS,
  REMINDER_SUBJECT_HINT,
  REMINDER_SUBJECT_LABEL,
} from "@/lib/reminders";
import { useGetPeriodProformaSettingsQuery } from "@/store/api/proformasApi";
import {
  useListReminderRulesQuery,
  useUpdateReminderRuleMutation,
} from "@/store/api/remindersApi";
import type { ReminderRuleItem, ReminderSubject } from "@/types";

/** Settings > Reminders: one row per kind of reminder, with its reminders listed on the right. */
export function RemindersManagement() {
  const uid = useId();
  const canConfigure = usePermission("REMINDERS", "configure");
  const { currentData, data, isLoading, isError, isFetching, refetch } =
    useListReminderRulesQuery({});
  const [update] = useUpdateReminderRuleMutation();
  // The hint names the proforma lead time; only people who may open that setting can read it.
  const canSeePeriodSettings = usePermission("PROFORMAS", "configure");
  const { data: periodSettings } = useGetPeriodProformaSettingsQuery(
    canSeePeriodSettings ? undefined : skipToken,
  );
  const clientDialog = useExitableDialog<{ rule: ReminderRuleItem | null }>();
  const documentDialog = useExitableDialog<{ rule: ReminderRuleItem | null }>();
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const formDialog = useExitableDialog<{
    rule: ReminderRuleItem | null;
    subject: ReminderSubject;
  }>();
  const deleteDialog = useExitableDialog<ReminderRuleItem>();
  const { hide: hideForm } = formDialog;
  const { hide: hideDelete } = deleteDialog;
  const { hide: hideClient } = clientDialog;
  const { hide: hideDocuments } = documentDialog;

  // The page can stay mounted but hidden; close any dialog when it is hidden.
  useEffect(
    () => () => {
      hideForm();
      hideDelete();
      hideClient();
      hideDocuments();
    },
    [hideForm, hideDelete, hideClient, hideDocuments],
  );

  const rules = currentData?.items ?? (isError ? undefined : data?.items);
  const clientRule =
    rules?.find(
      (rule) => rule.isClientSchedule && rule.subject === "PAYMENT_DUE",
    ) ?? null;
  const documentRule =
    rules?.find(
      (rule) => rule.isClientSchedule && rule.subject === "DOCUMENT_REQUEST",
    ) ?? null;
  const proformaLead =
    periodSettings?.auto === false
      ? "Proformas for later periods are not sent automatically (see Settings > Proformas)."
      : periodSettings
        ? `The proforma itself goes ${periodSettings.daysBefore === 0 ? "on the due date" : `${periodSettings.daysBefore} ${periodSettings.daysBefore === 1 ? "day" : "days"} before`}, set under Settings > Proformas.`
        : "The proforma itself goes before the due date, set under Settings > Proformas.";

  async function toggle(rule: ReminderRuleItem, isActive: boolean) {
    setBusyIds((ids) => [...ids, rule.id]);
    try {
      await update({ id: rule.id, version: rule.version, isActive }).unwrap();
    } catch (failure) {
      if (isApiError(failure) && failure.status === 409) {
        toast.error("This reminder was just changed", {
          action: { label: "Reload", onClick: () => void refetch() },
        });
      } else {
        toast.error(
          isApiError(failure) ? failure.message : "Could not save. Try again.",
        );
      }
    } finally {
      setBusyIds((ids) => ids.filter((id) => id !== rule.id));
    }
  }

  /** The one client schedule of a kind: its row with Change, or the empty line and a set-up button. */
  const clientSchedule = (
    rule: ReminderRuleItem | null,
    emptyText: string,
    setUpLabel: string,
    dialog: typeof clientDialog,
  ) => (
    <>
      {rule ? (
        <ul className="mb-3 divide-y divide-border/60">
          <ReminderRuleRow
            rule={rule}
            busy={busyIds.includes(rule.id)}
            editLabel="Change"
            onToggle={(item, isActive) => void toggle(item, isActive)}
            onEdit={(item) => dialog.show({ rule: item })}
            onDelete={(item) => deleteDialog.show(item)}
          />
        </ul>
      ) : (
        <p className="mb-3 text-sm text-muted-foreground">{emptyText}</p>
      )}
      {!rule && canConfigure ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11"
          onClick={() => dialog.show({ rule: null })}
        >
          <HugeiconsIcon
            icon={Add01Icon}
            strokeWidth={2}
            data-icon="inline-start"
          />
          {setUpLabel}
        </Button>
      ) : null}
      {!canConfigure && rule ? (
        <p className="text-sm text-muted-foreground">
          You can see these reminders. Ask an admin to change them.
        </p>
      ) : null}
    </>
  );

  const addButton = (subject: ReminderSubject) =>
    canConfigure ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="max-md:h-11"
        onClick={() => formDialog.show({ rule: null, subject })}
      >
        <HugeiconsIcon
          icon={Add01Icon}
          strokeWidth={2}
          data-icon="inline-start"
        />
        Add reminder
      </Button>
    ) : null;

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      {isError && rules ? (
        <Alert variant="destructive">
          <AlertTitle>Reminders could not be refreshed</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            What you see may be out of date.
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading reminders"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : !rules ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Reminders could not be loaded</AlertTitle>
            <AlertDescription>
              Something went wrong. Try again.
            </AlertDescription>
          </Alert>
          <div>
            <Button
              variant="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="divide-y">
            {REMINDER_SUBJECTS.map((subject) => {
              const own = rules.filter(
                (rule) => rule.subject === subject && !rule.isClientSchedule,
              );
              return (
                <Fragment key={subject}>
                  {subject === "PAYMENT_DUE" ? (
                    <SettingRow
                      id={`${uid}-client`}
                      title="Reminders to the client"
                      hint={`Emails to the company's billing contacts while a payment is unpaid. They start on the due day. ${proformaLead} Never more than 30 days late.`}
                    >
                      {clientSchedule(
                        clientRule,
                        "The client is not reminded.",
                        "Set up client reminders",
                        clientDialog,
                      )}
                    </SettingRow>
                  ) : null}
                  <SettingRow
                    id={`${uid}-${subject}`}
                    title={REMINDER_SUBJECT_LABEL[subject]}
                    hint={REMINDER_SUBJECT_HINT[subject]}
                  >
                    {own.length === 0 ? (
                      <p className="mb-3 text-sm text-muted-foreground">
                        {REMINDER_SUBJECT_FACTS[subject].emptyText ??
                          `No reminders. Nobody is reminded about ${REMINDER_SUBJECT_FACTS[subject].noun}.`}
                      </p>
                    ) : (
                      <ul className="mb-3 divide-y divide-border/60">
                        {own.map((rule) => (
                          <ReminderRuleRow
                            key={rule.id}
                            rule={rule}
                            busy={busyIds.includes(rule.id)}
                            onToggle={(item, isActive) =>
                              void toggle(item, isActive)
                            }
                            onEdit={(item) =>
                              formDialog.show({
                                rule: item,
                                subject: item.subject,
                              })
                            }
                            onDelete={(item) => deleteDialog.show(item)}
                          />
                        ))}
                      </ul>
                    )}
                    {addButton(subject)}
                    {!canConfigure && own.length > 0 ? (
                      <p className="text-sm text-muted-foreground">
                        You can see these reminders. Ask an admin to change
                        them.
                      </p>
                    ) : null}
                  </SettingRow>
                </Fragment>
              );
            })}
            <SettingRow
              id={`${uid}-documents`}
              title={REMINDER_SUBJECT_LABEL.DOCUMENT_REQUEST}
              hint={REMINDER_SUBJECT_HINT.DOCUMENT_REQUEST}
            >
              {clientSchedule(
                documentRule,
                REMINDER_SUBJECT_FACTS.DOCUMENT_REQUEST.emptyText ??
                  "Clients are not reminded about documents.",
                "Set up reminders",
                documentDialog,
              )}
            </SettingRow>
          </div>
          <p className="text-sm text-muted-foreground">
            Changes apply only to reminders not sent yet. Overdue reminders that
            fall on a day off wait for the next working day (days off are set
            under Follow-ups).
          </p>
        </>
      )}

      <ReminderRuleDialog
        open={formDialog.open}
        session={formDialog.session}
        value={formDialog.value}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
        onReload={() => void refetch()}
      />
      <ClientReminderDialog
        open={clientDialog.open}
        session={clientDialog.session}
        value={clientDialog.value}
        onClose={clientDialog.hide}
        onExited={clientDialog.clear}
        onReload={() => void refetch()}
      />
      <ClientReminderDialog
        subject="DOCUMENT_REQUEST"
        open={documentDialog.open}
        session={documentDialog.session}
        value={documentDialog.value}
        onClose={documentDialog.hide}
        onExited={documentDialog.clear}
        onReload={() => void refetch()}
      />
      <DeleteReminderRuleDialog
        open={deleteDialog.open}
        session={deleteDialog.session}
        rule={deleteDialog.value}
        onClose={deleteDialog.hide}
        onExited={deleteDialog.clear}
        onReload={() => void refetch()}
      />
    </div>
  );
}
