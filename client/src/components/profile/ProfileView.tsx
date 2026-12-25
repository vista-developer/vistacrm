"use client";

import { toast } from "sonner";
import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { NotificationSettings } from "@/components/notifications/NotificationSettings";
import { AvatarField } from "@/components/profile/AvatarField";
import { EmailSignatureField } from "@/components/profile/EmailSignatureField";
import { ProfileHeaderCard } from "@/components/profile/ProfileHeaderCard";
import { WorkInfoCard } from "@/components/profile/WorkInfoCard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import { useGetMeQuery } from "@/store/api/authApi";
import { useAppDispatch } from "@/store";
import {
  usersApi,
  useGetMyProfileQuery,
  useRemoveMyAvatarMutation,
  useUpdateMyProfileMutation,
} from "@/store/api/usersApi";
import { useState } from "react";
import type { MyProfile } from "@/types";

function SectionTitle({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      aria-label="Loading your profile"
    >
      <ContentSurface className="flex items-center gap-6">
        <Skeleton className="size-24 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      </ContentSurface>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-6">
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
        <div className="flex flex-col gap-6">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

function ProfileBody({ profile }: { profile: MyProfile }) {
  const dispatch = useAppDispatch();
  const { data: me } = useGetMeQuery();
  const [removeAvatar] = useRemoveMyAvatarMutation();
  const [updateProfile, { isLoading: savingSignature }] =
    useUpdateMyProfileMutation();
  const [signatureError, setSignatureError] = useState("");

  async function saveSignature(next: string | null) {
    setSignatureError("");
    try {
      await updateProfile({ emailSignature: next }).unwrap();
      toast.success("Signature saved");
    } catch (failure) {
      setSignatureError(
        isApiError(failure)
          ? (failure.fieldErrors?.emailSignature?.[0] ?? failure.message)
          : "The signature could not be saved. Try again.",
      );
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <ProfileHeaderCard
        profile={profile}
        isSuperAdmin={me?.isSuperAdmin ?? false}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <ContentSurface id="picture" className="scroll-mt-20">
            <SectionTitle
              title="Profile picture"
              hint="Shown next to your name on records, lists and the activity timeline."
            />
            <AvatarField
              person={profile}
              idPrefix="profile-avatar"
              onUpload={async (file, progressKey) => {
                await dispatch(
                  usersApi.endpoints.uploadMyAvatar.initiate(
                    { userId: profile.id, file, progressKey },
                    { track: false },
                  ),
                ).unwrap();
              }}
              onRemove={async () => {
                await removeAvatar({ userId: profile.id }).unwrap();
              }}
            />
          </ContentSurface>
          <ContentSurface id="signature" className="scroll-mt-20">
            <SectionTitle
              title="Email signature"
              hint="Plain text, added under your message in emails you send to clients."
            />
            <EmailSignatureField
              key={profile.updatedAt}
              value={profile.emailSignature}
              senderName={profile.name}
              onSave={(next) => void saveSignature(next)}
              saving={savingSignature}
              error={signatureError}
            />
          </ContentSurface>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <WorkInfoCard profile={profile} />
          <PasswordSurface />
        </div>
      </div>
      <NotificationSettings />
    </div>
  );
}

function PasswordSurface() {
  return (
    <ContentSurface>
      <SectionTitle
        title="Password"
        hint="Your other sessions will be signed out."
      />
      <ChangePasswordForm variant="plain" />
    </ContentSurface>
  );
}

/** `/profile`: header card, picture, signature, read-only work details and password. */
export function ProfileView() {
  const { data, isLoading, isError, refetch, isFetching } =
    useGetMyProfileQuery();

  if (isLoading) return <ProfileSkeleton />;

  if (isError || !data) {
    return (
      <div className="flex flex-col gap-6">
        <Alert variant="destructive">
          <AlertTitle>Your profile could not be loaded.</AlertTitle>
          <AlertDescription>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              {isFetching ? "Retrying…" : "Retry"}
            </Button>
          </AlertDescription>
        </Alert>
        <div className="max-w-xl">
          <PasswordSurface />
        </div>
      </div>
    );
  }

  return <ProfileBody profile={data} />;
}
