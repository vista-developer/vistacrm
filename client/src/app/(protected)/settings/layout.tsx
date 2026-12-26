import { SettingsBackLink } from "@/components/settings/SettingsBackLink";

// The same tree on every path: a per-path wrapper would remount the Meta OAuth callback.
export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <SettingsBackLink />
      {children}
    </div>
  );
}
