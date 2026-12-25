"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useGetLegalEntityQuery } from "@/store/api/legalApi";

/** `tel:` wants digits and a leading plus only. */
const dialable = (phone: string) => phone.replace(/[^\d+]/g, "");

/**
 * The firm's contact details, from the public legal-entity route (Settings > Company). Skeleton
 * lines while loading; if they cannot be loaded the block says so and the page still reads.
 */
export function LegalContactBlock() {
  const { data, isLoading, isError } = useGetLegalEntityQuery();

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading contact details" className="grid gap-2">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-5 w-72" />
        <Skeleton className="h-5 w-40" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Contact details could not be loaded. Please try again later.
      </p>
    );
  }

  const privacy = data.privacyEmail ?? data.email;
  const link =
    "text-primary underline-offset-4 hover:underline print:text-foreground";
  return (
    <address className="grid gap-1 text-base leading-7 not-italic">
      <p className="font-medium">{data.legalName}</p>
      {data.addressLines.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
      {privacy ? (
        <p>
          Privacy requests:{" "}
          <a href={`mailto:${privacy}`} className={link}>
            {privacy}
          </a>
        </p>
      ) : null}
      {data.email && data.email !== privacy ? (
        <p>
          Email:{" "}
          <a href={`mailto:${data.email}`} className={link}>
            {data.email}
          </a>
        </p>
      ) : null}
      {data.phone ? (
        <p>
          Phone:{" "}
          <a href={`tel:${dialable(data.phone)}`} dir="ltr" className={link}>
            {data.phone}
          </a>
        </p>
      ) : null}
      {data.website ? <p>Website: {data.website}</p> : null}
    </address>
  );
}
