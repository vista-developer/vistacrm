"use client";

import Link from "next/link";
import { useGetMyProfileQuery } from "@/store/api/usersApi";

/**
 * Read-only: the sender's own email signature, shown under the message in send dialogs. It is
 * read by the server at send time, never sent from here. A loading or failed profile never blocks
 * sending, so nothing is shown in those cases.
 */
export function YourSignatureBlock() {
  const { data } = useGetMyProfileQuery();
  if (!data) return null;
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Your signature</p>
        <Link
          href="/profile#signature"
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          Change in your profile
        </Link>
      </div>
      {data.emailSignature ? (
        <p className="rounded-xl bg-muted/40 p-3 text-sm whitespace-pre-line">
          {data.emailSignature}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          No email signature. Add one in your profile.
        </p>
      )}
    </div>
  );
}
