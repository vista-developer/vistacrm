import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SkipLink() {
  return (
    <a
      href="#main"
      className={cn(
        buttonVariants(),
        "sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50",
      )}
    >
      Skip to main content
    </a>
  );
}
