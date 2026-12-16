"use client";

import { useState } from "react";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Button } from "@/components/ui/button";
import { readableAnswer } from "@/lib/readable-answer";
import type { LeadDetail } from "@/types";

export function LeadNeeds({
  lead,
  onEdit,
}: {
  lead: LeadDetail;
  onEdit: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const answers = lead.intakeAnswers;
  return (
    <ContentSurface aria-labelledby="lead-needs-title" className="min-w-0">
      <h2
        id="lead-needs-title"
        className="text-xl font-semibold tracking-tight"
      >
        What they need
      </h2>
      {lead.requirement && (
        <p className="mt-3 text-lg leading-relaxed whitespace-pre-wrap wrap-anywhere">
          {lead.requirement}
        </p>
      )}
      {answers.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-medium text-muted-foreground">
            From the form
          </h3>
          <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {answers
              .slice(0, expanded ? answers.length : 8)
              .map(({ question, answer }, i) => (
                <div
                  key={i}
                  className={
                    answer.length > 60 ? "min-w-0 sm:col-span-2" : "min-w-0"
                  }
                >
                  <dt className="text-sm whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                    {readableAnswer(question, true)}
                  </dt>
                  <dd className="mt-1 text-base font-medium whitespace-pre-wrap wrap-anywhere">
                    {readableAnswer(answer)}
                  </dd>
                </div>
              ))}
          </dl>
          {answers.length > 8 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-3 -ms-2"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded
                ? "Show fewer answers"
                : `Show all ${answers.length} answers`}
            </Button>
          )}
        </div>
      ) : (
        !lead.requirement && (
          <div className="mt-3">
            <p className="text-sm text-muted-foreground">Nothing written yet</p>
            {lead.actions.edit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-1 -ms-2"
                onClick={onEdit}
              >
                Add what they need
              </Button>
            )}
          </div>
        )
      )}
    </ContentSurface>
  );
}
