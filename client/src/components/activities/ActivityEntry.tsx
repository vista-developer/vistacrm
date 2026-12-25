"use client";

import { UserAvatar } from "@/components/common/UserAvatar";
import Link from "next/link";
import { useRef } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { TimelineRow } from "@/components/activities/TimelineRow";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import {
  ACTIVITY_ICON,
  ACTIVITY_NOUN,
  ACTIVITY_VERB,
  authorName,
  entityHref,
} from "@/lib/activities";
import { fullDateTime, relativeTime } from "@/lib/relative-time";
import type { TimelineActivity } from "@/types";

export type ActivityHandlers = {
  /** `trigger` is the menu button, so focus can go back to it when the dialog closes. */
  onEdit: (activity: TimelineActivity, trigger: HTMLElement | null) => void;
  onDelete: (activity: TimelineActivity, trigger: HTMLElement | null) => void;
};

const ORIGIN_NOUN = {
  LEADS: "lead",
  ACCOUNTS: "company",
  CONTACTS: "contact",
  DEALS: "deal",
} as const;

/** "Sara logged a meeting: VAT review". The subject is the part to scan for. */
function Heading({ activity }: { activity: TimelineActivity }) {
  return (
    <p className="text-sm wrap-anywhere">
      <UserAvatar
        person={activity.author}
        size="sm"
        decorative
        className="mr-1.5 inline-flex align-middle"
      />
      <span className="font-medium">{authorName(activity)}</span>{" "}
      {ACTIVITY_VERB[activity.type]}
      {activity.subject ? (
        <>
          : <span className="font-medium">{activity.subject}</span>
        </>
      ) : null}
    </p>
  );
}

/** "on the deal Website redesign", linked to that record. */
function OriginLink({
  origin,
}: {
  origin: NonNullable<TimelineActivity["origin"]>;
}) {
  return (
    <>
      on the {ORIGIN_NOUN[origin.entity]}{" "}
      <Link
        href={entityHref(origin.entity, origin.id)}
        className="font-medium text-foreground underline underline-offset-4"
      >
        {origin.name}
      </Link>
    </>
  );
}

/** "on the deal Website redesign" with a link, and "edited". Nothing when there is neither. */
function Meta({ activity }: { activity: TimelineActivity }) {
  const timeZone = useCompanyTimeZone();
  const { origin, editedAt } = activity;
  if (!origin && !editedAt) return null;
  return (
    <p className="text-xs text-muted-foreground wrap-anywhere">
      {origin ? <OriginLink origin={origin} /> : null}
      {origin && editedAt ? " · " : null}
      {editedAt ? (
        <span title={fullDateTime(editedAt, timeZone)}>edited</span>
      ) : null}
    </p>
  );
}

function Body({ text }: { text: string }) {
  return (
    <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
      {text}
    </p>
  );
}

/** The Edit / Delete menu, drawn from what the server allows. Nothing when neither is allowed. */
function EntryMenu({
  activity,
  onEdit,
  onDelete,
}: { activity: TimelineActivity } & ActivityHandlers) {
  const trigger = useRef<HTMLButtonElement>(null);
  if (!activity.actions.edit && !activity.actions.delete) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${ACTIVITY_NOUN[activity.type]} by ${activity.author.name}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {activity.actions.edit ? (
          <DropdownMenuItem
            onClick={() => onEdit(activity, trigger.current)}
          >
            Edit
          </DropdownMenuItem>
        ) : null}
        {activity.actions.delete ? (
          <DropdownMenuItem
            variant="destructive"
            onClick={() => onDelete(activity, trigger.current)}
          >
            Delete
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One entry of the timeline: marker, who and what, the text, where it was logged. */
export function ActivityEntry({
  activity,
  clock,
  onEdit,
  onDelete,
}: {
  activity: TimelineActivity;
  clock: string;
} & ActivityHandlers) {
  return (
    <TimelineRow
      at={activity.at}
      clock={clock}
      marker={
        <HugeiconsIcon icon={ACTIVITY_ICON[activity.type]} className="size-4" />
      }
      title={<Heading activity={activity} />}
      actions={
        <EntryMenu activity={activity} onEdit={onEdit} onDelete={onDelete} />
      }
    >
      <Meta activity={activity} />
      <Body text={activity.body} />
    </TimelineRow>
  );
}

/**
 * The same entry as a dense list row, for a record's Overview: type icon, who and what, how long
 * ago and where, then the text.
 */
export function ActivityCompactEntry({
  activity,
  onEdit,
  onDelete,
}: { activity: TimelineActivity } & ActivityHandlers) {
  const timeZone = useCompanyTimeZone();
  return (
    <li className="min-w-0 py-3">
      <div className="flex items-start gap-2">
        <HugeiconsIcon
          icon={ACTIVITY_ICON[activity.type]}
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
        <div className="min-w-0 flex-1">
          <Heading activity={activity} />
          <p className="text-xs text-muted-foreground wrap-anywhere">
            <time dateTime={activity.at} title={fullDateTime(activity.at, timeZone)}>
              {relativeTime(activity.at)}
            </time>
            {activity.origin ? (
              <>
                {" · "}
                <OriginLink origin={activity.origin} />
              </>
            ) : null}
            {activity.editedAt ? (
              <span title={fullDateTime(activity.editedAt, timeZone)}> · edited</span>
            ) : null}
          </p>
        </div>
        <EntryMenu activity={activity} onEdit={onEdit} onDelete={onDelete} />
      </div>
      <div className="mt-1.5 ps-6">
        <Body text={activity.body} />
      </div>
    </li>
  );
}
