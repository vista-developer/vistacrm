"use client";

import { UserAvatar } from "@/components/common/UserAvatar";
import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { UserCombobox } from "@/components/users/UserCombobox";
import type { UserOption } from "@/types";

export type TeamMember = UserOption & {
  isActive?: boolean;
  manageable?: boolean;
};

/** Member list with remove buttons plus a searchable picker to add users. */
export function MemberPicker({
  id,
  members,
  onChange,
  disabled,
}: {
  id: string;
  members: TeamMember[];
  onChange: (next: TeamMember[]) => void;
  disabled?: boolean;
}) {
  // Remounting the combobox after each pick clears its input text.
  const [pickerKey, setPickerKey] = useState(0);

  return (
    <div className="flex flex-col gap-3">
      <UserCombobox
        key={pickerKey}
        id={id}
        value={null}
        placeholder="Search users to add"
        excludeIds={members.map((m) => m.id)}
        disabled={disabled}
        onChange={(user) => {
          if (!user) return;
          onChange([...members, user]);
          setPickerKey((k) => k + 1);
        }}
      />
      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground">No members yet.</p>
      ) : (
        <ul
          className="flex max-h-56 flex-col gap-1 overflow-y-auto"
          aria-label="Team members"
        >
          {members.map((member) => (
            <li
              key={member.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-1.5 text-sm"
            >
              <UserAvatar person={member} size="sm" decorative />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {member.name}
                  {member.isActive === false ? (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      (inactive)
                    </span>
                  ) : null}
                </span>
                {member.email ? (
                  <span className="block truncate text-xs text-muted-foreground">
                    {member.email}
                  </span>
                ) : null}
              </span>
              {member.manageable === false ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  Can&apos;t remove
                </span>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  aria-label={`Remove ${member.name}`}
                  onClick={() =>
                    onChange(members.filter((m) => m.id !== member.id))
                  }
                >
                  <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
