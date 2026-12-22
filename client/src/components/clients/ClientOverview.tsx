"use client";

import Link from "next/link";
import { RecordNotes } from "@/components/activities/RecordNotes";
import { RecordFollowUps } from "@/components/follow-ups/RecordFollowUps";
import { RecordFileDrop } from "@/components/files/RecordFileDrop";
import { RecordFiles } from "@/components/files/RecordFiles";
import { Detail, NotSet } from "@/components/common/DetailFields";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { usePermission } from "@/hooks/usePermission";
import type { RecordFiles as RecordFilesState } from "@/hooks/useRecordFiles";
import { countryName } from "@/lib/countries";
import type { ClientDetail } from "@/types";

function formatAddress(c: ClientDetail): string | null {
  const parts = [
    c.addressLine1,
    c.addressLine2,
    c.city,
    c.region,
    c.postalCode,
    countryName(c.country),
  ]
    .map((p) => p?.trim())
    .filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

/**
 * Overview tab: the company's details, its main contact and who gets the bills on the left; follow-ups,
 * notes and files (the company's own) on the right. One column on a phone.
 */
export function ClientOverview({
  client,
  files,
}: {
  client: ClientDetail;
  files: RecordFilesState;
}) {
  const canReadNotes = usePermission("ACTIVITIES", "view");
  const canAddNotes = usePermission("ACTIVITIES", "create");
  const canViewFollowUps = usePermission("TASKS", "view");
  const canEdit = usePermission("ACCOUNTS", "edit");
  const canViewContacts = usePermission("CONTACTS", "view");
  const address = formatAddress(client);
  return (
    <RecordFileDrop
      files={files}
      className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]"
    >
      <div className="grid min-w-0 gap-4">
        <ContentSurface aria-label="Company details" className="grid gap-5">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <Detail label="TRN">
              {client.trn ? (
                <span className="tabular-nums">{client.trn}</span>
              ) : (
                <NotSet />
              )}
            </Detail>
            <Detail label="Trade licence number">
              {client.tradeLicenseNumber ?? <NotSet />}
            </Detail>
            <Detail label="Phone">
              {client.phone ? (
                <span dir="ltr" className="tabular-nums">
                  {client.phone}
                </span>
              ) : (
                <NotSet />
              )}
            </Detail>
            <Detail label="Website">{client.website ?? <NotSet />}</Detail>
            <div className="sm:col-span-2">
              <Detail label="Address">{address ?? <NotSet />}</Detail>
            </div>
          </dl>
        </ContentSurface>
        <ContentSurface aria-label="Contacts" className="grid gap-5">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <Detail label="Primary contact">
              {client.primaryContact ? (
                <span className="wrap-anywhere">
                  {canViewContacts ? (
                    <Link
                      href={`/contacts/${client.primaryContact.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {client.primaryContact.name}
                    </Link>
                  ) : (
                    <span className="font-medium">
                      {client.primaryContact.name}
                    </span>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    {[client.primaryContact.email, client.primaryContact.phone]
                      .filter(Boolean)
                      .join(" · ") || "No email or phone"}
                  </span>
                </span>
              ) : (
                <NotSet />
              )}
            </Detail>
            <Detail label="Bills go to">
              {client.billingContacts.length > 0 ? (
                <ul className="grid gap-1">
                  {client.billingContacts.map((contact) => (
                    <li key={contact.id} className="wrap-anywhere">
                      {canViewContacts ? (
                        <Link
                          href={`/contacts/${contact.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {contact.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{contact.name}</span>
                      )}{" "}
                      <span className="text-muted-foreground">
                        {contact.email ?? "No email"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <NotSet />
              )}
            </Detail>
          </dl>
        </ContentSurface>
      </div>
      <div className="grid min-w-0 gap-4">
        {canViewFollowUps ? (
          <RecordFollowUps
            key={`follow-ups-${client.id}`}
            entity="ACCOUNTS"
            recordId={client.id}
            recordName={client.name}
            ownerId={client.owner.id}
            canEdit={canEdit}
          />
        ) : null}
        {canReadNotes ? (
          <RecordNotes
            key={`notes-${client.id}`}
            entity="ACCOUNTS"
            recordId={client.id}
            recordName={client.name}
            canAdd={canAddNotes && canEdit}
          />
        ) : null}
        <RecordFiles />
      </div>
    </RecordFileDrop>
  );
}
