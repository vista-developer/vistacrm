import type { ReactNode } from "react";

/**
 * One setting: what it is on the left (title and a hint), its controls on the right. Stacked on a
 * phone. Put several in a `divide-y` parent. `id` names the group for assistive technology.
 */
export function SettingRow({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-labelledby={id}
      aria-describedby={`${id}-hint`}
      className="grid gap-x-12 gap-y-4 py-6 first:pt-0 md:grid-cols-[18rem_minmax(0,1fr)]"
    >
      <div className="grid content-start gap-1">
        <h3 id={id} className="text-sm font-medium">
          {title}
        </h3>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
