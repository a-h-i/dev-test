import { requireOrgAdmin } from "@/lib/auth";
import { getOrgLinearConfig } from "@/lib/org-linear-config";
import { LinearSettingsForm } from "@/components/settings/linear-settings-form";

export default async function SettingsPage() {
  const { orgId } = await requireOrgAdmin();
  const config = await getOrgLinearConfig(orgId);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  // Never send the full API key to the client — return a masked version.
  const maskedApiKey = config?.linearApiKey
    ? `lin_api_...${config.linearApiKey.slice(-4)}`
    : null;

  return (
    <div className="px-6 py-8 max-w-lg mx-auto">
      <h1 className="text-lg font-semibold mb-1">Settings</h1>
      <p className="text-sm text-muted-foreground mb-8">
        Configure your Linear integration to automatically sync requests as issues.
      </p>

      <LinearSettingsForm
        orgId={orgId}
        appUrl={appUrl}
        hasExistingConfig={!!config?.linearApiKey && !!config?.linearTeamId}
        maskedApiKey={maskedApiKey}
      />
    </div>
  );
}