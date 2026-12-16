"use client";

import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";
import {
  useCreateStageMutation,
  useUpdateStageMutation,
} from "@/store/api/pipelinesApi";
import { isApiError } from "@/lib/api-error";
import { STAGE_NAME_MAX_LENGTH } from "@/lib/constants";
import { applyApiError } from "@/lib/form-errors";
import type { PipelineStage, UpdateStageRequest } from "@/types";

const CHANCE_MESSAGE = "Enter a whole number from 0 to 100";

function buildSchema(withChance: boolean) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(
        STAGE_NAME_MAX_LENGTH,
        `Name must be ${STAGE_NAME_MAX_LENGTH} characters or fewer`,
      ),
    // Kept as text so "12.5" and "" can be refused with a clear message.
    probability: withChance
      ? z
          .string()
          .trim()
          .regex(/^\d{1,3}$/, CHANCE_MESSAGE)
          .refine((v) => Number(v) <= 100, CHANCE_MESSAGE)
      : z.string(),
  });
}

type StageValues = z.infer<ReturnType<typeof buildSchema>>;

/**
 * Add (no `stage`) or edit. Stays mounted and is driven by `open`; the form inside is keyed by
 * `session`, so it starts fresh each time. It cannot be dismissed while saving.
 */
export function StageFormDialog({
  open,
  session,
  pipelineId,
  stage,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  pipelineId: string | null;
  stage: PipelineStage | null;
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
        <StageForm
          key={session}
          pipelineId={pipelineId}
          stage={stage}
          onClose={onClose}
          onBusyChange={setBusy}
        />
      </DialogContent>
    </Dialog>
  );
}

function StageForm({
  pipelineId,
  stage,
  onClose,
  onBusyChange,
}: {
  pipelineId: string | null;
  stage: PipelineStage | null;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [createStage] = useCreateStageMutation();
  const [updateStage] = useUpdateStageMutation();
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Won and Lost have a fixed chance, so only the name is shown for them.
  const withChance = stage ? stage.actions.editProbability : true;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<StageValues>({
    resolver: zodResolver(buildSchema(withChance)),
    defaultValues: {
      name: stage?.name ?? "",
      probability: stage ? String(stage.probability) : "",
    },
  });

  function setBusyState(next: boolean) {
    setSaving(next);
    onBusyChange(next);
  }

  async function onSubmit(values: StageValues) {
    if (submitting.current || !pipelineId) return;
    submitting.current = true;
    setBusyState(true);
    setFormError(null);
    try {
      if (stage) {
        const body: UpdateStageRequest = {};
        if (values.name !== stage.name) body.name = values.name;
        if (withChance && Number(values.probability) !== stage.probability) {
          body.probability = Number(values.probability);
        }
        if (Object.keys(body).length === 0) {
          onClose();
          return;
        }
        await updateStage({ pipelineId, stageId: stage.id, ...body }).unwrap();
        toast.success("Stage saved");
      } else {
        await createStage({
          pipelineId,
          name: values.name,
          probability: Number(values.probability),
        }).unwrap();
        toast.success("Stage added");
      }
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This stage no longer exists.");
        onClose();
        return;
      }
      applyApiError<StageValues>(err, {
        setError,
        setFormError,
        fields: ["name", "probability"],
        fieldFor: (e) =>
          e.status === 409 && /name/i.test(e.message) ? "name" : null,
      });
    } finally {
      submitting.current = false;
      setBusyState(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{stage ? "Edit stage" : "Add stage"}</DialogTitle>
        <DialogDescription>
          {stage
            ? withChance
              ? "Change the name or the chance to win."
              : "Change the name."
            : "You can drag it to another place after adding it."}
        </DialogDescription>
      </DialogHeader>
      <form
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        noValidate
        aria-busy={saving}
      >
        <FieldGroup>
          <div aria-live="polite">
            {formError ? (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <Field data-invalid={errors.name ? true : undefined}>
            <FieldLabel htmlFor="stage-name">Name</FieldLabel>
            <Input
              id="stage-name"
              autoComplete="off"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "stage-name-error" : undefined}
              {...register("name")}
            />
            {errors.name ? (
              <FieldError id="stage-name-error" role="alert">
                {errors.name.message}
              </FieldError>
            ) : null}
          </Field>
          {withChance ? (
            <Field data-invalid={errors.probability ? true : undefined}>
              <FieldLabel htmlFor="stage-probability">Chance to win</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="stage-probability"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  step={1}
                  autoComplete="off"
                  className="tabular-nums"
                  aria-invalid={errors.probability ? true : undefined}
                  aria-describedby={
                    errors.probability ? "stage-probability-error" : undefined
                  }
                  {...register("probability")}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>%</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              {errors.probability ? (
                <FieldError id="stage-probability-error" role="alert">
                  {errors.probability.message}
                </FieldError>
              ) : null}
            </Field>
          ) : null}
        </FieldGroup>
        <DialogFooter className="mt-6">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : stage ? "Save stage" : "Add stage"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
