/**
 * The calmer look shared by the dashboard's staff tables (and the Sales report's): a muted wrap,
 * a muted header row with muted text, soft dividers and hover, and a totals row on a stronger
 * muted band. Classes only; the table primitive is untouched.
 */
export const STAFF_TABLE_WRAP = "overflow-x-auto rounded-xl bg-muted/20 ring-1 ring-foreground/5";
export const STAFF_HEAD_ROW = "border-border/40 bg-muted/50 hover:bg-muted/50";
export const STAFF_HEAD = "h-9 text-xs font-medium text-muted-foreground";
export const STAFF_ROW = "border-border/40 hover:bg-muted/40";
export const STAFF_TOTAL_ROW = "border-0 bg-muted/60 font-medium hover:bg-muted/60";
