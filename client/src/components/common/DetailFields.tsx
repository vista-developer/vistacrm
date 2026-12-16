import type { ReactNode } from "react";

export function NotSet() {
  return <span className="text-muted-foreground">Not set</span>;
}

/** One label and value pair inside a `dl`. */
export function Detail({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children ?? <NotSet />}</dd>
    </div>
  );
}

/** Titled two-column definition list for a detail page tab. */
export function DetailList({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
      <h3 className="text-sm font-medium">{title}</h3>
      <dl className="grid gap-4 sm:grid-cols-2">{children}</dl>
    </section>
  );
}
