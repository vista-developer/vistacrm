import { cn } from "@/lib/utils";

/** White rounded surface on the muted app background. Do not nest surfaces. */
export function ContentSurface({
  className,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "rounded-2xl bg-card text-card-foreground p-4 ring-1 ring-foreground/10 sm:p-6",
        className,
      )}
      {...props}
    />
  );
}
