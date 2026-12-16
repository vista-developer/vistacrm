/**
 * AppShell's `main` padding and its exact inverse, side by side so they cannot drift.
 * Full-bleed pages (ListPageLayout) apply the inverse as negative margins on themselves, so a
 * hidden, still-mounted page can never change another page's padding.
 */
export const MAIN_PADDING =
  "px-4 pt-4 pb-24 sm:px-6 sm:pt-5 md:pb-6 lg:px-8 lg:pt-6";

export const MAIN_PADDING_INVERSE =
  "-mx-4 -mt-4 -mb-24 sm:-mx-6 sm:-mt-5 md:-mb-6 lg:-mx-8 lg:-mt-6";
