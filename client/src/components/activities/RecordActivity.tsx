"use client";

import { useEffect } from "react";
import { ActivityTimeline } from "@/components/activities/ActivityTimeline";
import { useActivityDialogs } from "@/components/activities/useActivityDialogs";
import type { ReassignEntity } from "@/types";

/**
 * The Activity tab of a record: everything that happened, newest first. Notes are written and calls
 * logged on the Overview (`RecordNotes`), so each record has one note box.
 */
export function RecordActivity({
  entity,
  id,
  recordName,
}: {
  entity: ReassignEntity;
  id: string;
  recordName: string;
}) {
  const { edit, remove, dialogs, fallbackRef } = useActivityDialogs({
    entity,
    id,
    name: recordName,
  });

  // A file dropped beside the page must not make the browser open it and leave the app.
  useEffect(() => {
    if (entity !== "LEADS") return;
    const preventFileNavigation = (event: DragEvent) => {
      if (
        event.dataTransfer?.types.includes("Files") ||
        event.dataTransfer?.files.length
      ) {
        event.preventDefault();
      }
    };
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    return () => {
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
    };
  }, [entity]);

  return (
    <div className="grid min-w-0 gap-6">
      <section
        ref={fallbackRef}
        tabIndex={-1}
        aria-label="Activity"
        className="min-w-0 outline-none"
      >
        <ActivityTimeline
          entity={entity}
          id={id}
          onEdit={edit}
          onDelete={remove}
        />
      </section>
      {dialogs}
    </div>
  );
}
