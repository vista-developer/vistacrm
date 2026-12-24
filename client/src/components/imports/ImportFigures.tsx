/** A quiet row of labelled numbers: the check's counts, the result's counts. */
export function ImportFigures({
  items,
  label,
}: {
  label: string;
  items: { label: string; value: number }[];
}) {
  return (
    <dl
      aria-label={label}
      className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-muted/40 p-4 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4"
    >
      {items.map((item) => (
        <div key={item.label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="text-lg font-semibold tabular-nums">
            {item.value.toLocaleString("en")}
          </dd>
        </div>
      ))}
    </dl>
  );
}
