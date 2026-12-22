import { CopyButton } from "@/components/public-proforma/CopyButton";
import type { PublicProformaBank } from "@/types";

/** The seller's bank account as frozen in the document, with Copy for the two values to type. */
export function BankDetails({
  bank,
  number,
}: {
  bank: PublicProformaBank;
  number: string;
}) {
  const rows: { label: string; value: string; copy?: boolean }[] = [
    { label: "Account name", value: bank.accountName },
    { label: "Bank", value: bank.bankName },
    ...(bank.branch ? [{ label: "Branch", value: bank.branch }] : []),
    ...(bank.accountNumber
      ? [{ label: "Account number", value: bank.accountNumber, copy: true }]
      : []),
    { label: "IBAN", value: bank.iban, copy: true },
    ...(bank.swift ? [{ label: "SWIFT", value: bank.swift }] : []),
    { label: "Reference", value: number, copy: true },
  ];
  return (
    <section
      aria-labelledby="bank-heading"
      className="grid gap-4 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6"
    >
      <div className="grid gap-1">
        <h2 id="bank-heading" className="text-lg font-semibold">
          Pay by bank transfer
        </h2>
        <p className="text-sm text-muted-foreground">
          Use {number} as the reference, so we know which proforma you paid.
        </p>
      </div>
      <dl className="grid gap-3">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
          >
            <div className="grid min-w-0 gap-0.5">
              <dt className="text-xs text-muted-foreground">{row.label}</dt>
              <dd className="font-medium wrap-anywhere tabular-nums">{row.value}</dd>
            </div>
            {row.copy ? <CopyButton value={row.value} label={row.label} /> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}
