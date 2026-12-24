import type { ReactNode } from "react";
import { ReportsTabs } from "@/components/reports/ReportsTabs";

/** The Reports pages: the section tabs, then the tab's own toolbar and panels. */
export function ReportsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <ReportsTabs />
      {children}
    </div>
  );
}
