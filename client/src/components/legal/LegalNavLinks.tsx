import Link from "next/link";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/privacy-policy", label: "Privacy policy" },
  { href: "/terms-of-service", label: "Terms of service" },
  { href: "/data-deletion", label: "Delete my data" },
] as const;

/**
 * The public legal pages as a row of links. `only` limits it (the sign-in page and the quotation
 * layout show just the first two). Hidden in print.
 */
export function LegalNavLinks({
  only,
  label = "Legal",
  className,
}: {
  only?: (typeof LINKS)[number]["href"][];
  label?: string;
  className?: string;
}) {
  const links = only ? LINKS.filter((l) => only.includes(l.href)) : LINKS;
  return (
    <nav aria-label={label} className={cn("print:hidden", className)}>
      <ul className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {links.map((link, index) => (
          <li key={link.href} className="flex items-center gap-2">
            {index > 0 ? <span aria-hidden="true">·</span> : null}
            <Link
              href={link.href}
              className="inline-flex min-h-6 items-center rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
