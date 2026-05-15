# Phase 7a: Linear Settings Page

> **Status:** - [ ] Complete

**Goal:** Build the `/settings` page where org admins configure their Linear integration. Step 1: enter API key, load available teams, select a team, save. Step 2: after saving, display the org-specific webhook URL (for registering in Linear) and accept the signing secret.

**Prerequisite:** Phase 6 complete. `OrgLinearConfig` table and `src/lib/org-linear-config.ts` exist (Phase 2). `src/lib/linear.ts` with `fetchLinearTeams` exists (Phase 7).

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/server/actions/settings.ts` |
| Create | `src/components/settings/linear-settings-form.tsx` |
| Create | `src/app/(app)/settings/page.tsx` |
| Modify | `src/components/app-shell.tsx` — add Settings nav link |

---

## Steps

- [ ] **1. Write `src/server/actions/settings.ts`**
  ```ts
  "use server";

  import { z } from "zod";
  import { requireOrgAdmin } from "@/lib/auth";
  import {
    saveOrgLinearApiConfig,
    saveOrgLinearWebhookSecret,
  } from "@/lib/org-linear-config";
  import { fetchLinearTeams } from "@/lib/linear";

  // ---- Fetch teams for the "Load teams" button ----

  export type FetchTeamsState =
    | { status: "idle" }
    | { status: "success"; teams: { id: string; key: string; name: string }[] }
    | { status: "error"; message: string };

  export async function fetchLinearTeamsAction(
    _prev: FetchTeamsState,
    formData: FormData,
  ): Promise<FetchTeamsState> {
    await requireOrgAdmin();
    const apiKey = formData.get("apiKey");
    if (typeof apiKey !== "string" || !apiKey.trim()) {
      return { status: "error", message: "API key is required." };
    }
    try {
      const teams = await fetchLinearTeams(apiKey.trim());
      return { status: "success", teams };
    } catch {
      return { status: "error", message: "Could not fetch teams. Check your API key." };
    }
  }

  // ---- Save API key + team ----

  const SaveApiConfigSchema = z.object({
    linearApiKey: z.string().min(1, "API key is required"),
    linearTeamId: z.string().min(1, "Team is required"),
  });

  export type SaveApiConfigState =
    | { status: "idle" }
    | { status: "success" }
    | { status: "error"; message: string };

  export async function saveLinearApiConfigAction(
    _prev: SaveApiConfigState,
    formData: FormData,
  ): Promise<SaveApiConfigState> {
    const { orgId } = await requireOrgAdmin();
    const parsed = SaveApiConfigSchema.safeParse({
      linearApiKey: formData.get("linearApiKey"),
      linearTeamId: formData.get("linearTeamId"),
    });
    if (!parsed.success) {
      return { status: "error", message: "Please fill in both fields." };
    }
    await saveOrgLinearApiConfig(orgId, parsed.data);
    return { status: "success" };
  }

  // ---- Save webhook secret ----

  export type SaveWebhookSecretState =
    | { status: "idle" }
    | { status: "success" }
    | { status: "error"; message: string };

  export async function saveLinearWebhookSecretAction(
    _prev: SaveWebhookSecretState,
    formData: FormData,
  ): Promise<SaveWebhookSecretState> {
    const { orgId } = await requireOrgAdmin();
    const secret = formData.get("webhookSecret");
    if (typeof secret !== "string" || !secret.trim()) {
      return { status: "error", message: "Webhook secret is required." };
    }
    await saveOrgLinearWebhookSecret(orgId, secret.trim());
    return { status: "success" };
  }
  ```

- [ ] **2. Write `src/components/settings/linear-settings-form.tsx`**
  ```tsx
  "use client";

  import { useActionState, useEffect, useState } from "react";
  import { toast } from "sonner";
  import { Button } from "@/components/ui/button";
  import { Input } from "@/components/ui/input";
  import { Label } from "@/components/ui/label";
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
  } from "@/components/ui/select";
  import {
    fetchLinearTeamsAction,
    saveLinearApiConfigAction,
    saveLinearWebhookSecretAction,
    type FetchTeamsState,
    type SaveApiConfigState,
    type SaveWebhookSecretState,
  } from "@/server/actions/settings";

  type Props = {
    orgId: string;
    appUrl: string;
    hasExistingConfig: boolean;
    maskedApiKey: string | null; // e.g. "lin_api_...abc1"
  };

  export function LinearSettingsForm({
    orgId,
    appUrl,
    hasExistingConfig,
    maskedApiKey,
  }: Props) {
    const webhookUrl = `${appUrl}/api/webhooks/linear/${orgId}`;

    const [apiKeyInput, setApiKeyInput] = useState("");
    const [selectedTeamId, setSelectedTeamId] = useState("");

    const [teamsState, fetchTeamsAction, fetchPending] =
      useActionState<FetchTeamsState, FormData>(
        fetchLinearTeamsAction,
        { status: "idle" },
      );

    const [saveConfigState, saveConfigAction, savePending] =
      useActionState<SaveApiConfigState, FormData>(
        saveLinearApiConfigAction,
        { status: "idle" },
      );

    const [saveSecretState, saveSecretAction, saveSecretPending] =
      useActionState<SaveWebhookSecretState, FormData>(
        saveLinearWebhookSecretAction,
        { status: "idle" },
      );

    useEffect(() => {
      if (saveConfigState.status === "success") toast.success("Linear configuration saved.");
    }, [saveConfigState]);

    useEffect(() => {
      if (saveSecretState.status === "success") toast.success("Webhook secret saved.");
    }, [saveSecretState]);

    const teams = teamsState.status === "success" ? teamsState.teams : [];
    const showWebhookSection = hasExistingConfig || saveConfigState.status === "success";

    return (
      <div className="space-y-8">
        {/* Step 1: API key + team */}
        <section className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold">Step 1 — API key & team</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Enter your Linear Personal API key (write scope on Issues), then select a team.
            </p>
          </div>

          <form action={fetchTeamsAction} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="apiKey">Personal API key</Label>
              <div className="flex gap-2">
                <Input
                  id="apiKey"
                  name="apiKey"
                  type="password"
                  placeholder={maskedApiKey ?? "lin_api_..."}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  className="flex-1"
                />
                <Button type="submit" variant="outline" disabled={fetchPending}>
                  {fetchPending ? "Loading…" : "Load teams"}
                </Button>
              </div>
            </div>
            {teamsState.status === "error" && (
              <p className="text-xs text-destructive">{teamsState.message}</p>
            )}
          </form>

          {teams.length > 0 && (
            <form action={saveConfigAction} className="space-y-3">
              <input type="hidden" name="linearApiKey" value={apiKeyInput} />

              <div className="space-y-1.5">
                <Label>Team</Label>
                <Select
                  name="linearTeamId"
                  value={selectedTeamId}
                  onValueChange={setSelectedTeamId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a team" />
                  </SelectTrigger>
                  <SelectContent>
                    {teams.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({t.key})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {saveConfigState.status === "error" && (
                <p className="text-xs text-destructive">{saveConfigState.message}</p>
              )}

              <Button type="submit" disabled={savePending || !selectedTeamId}>
                {savePending ? "Saving…" : "Save configuration"}
              </Button>
            </form>
          )}
        </section>

        {/* Step 2: Webhook URL + secret */}
        {showWebhookSection && (
          <section className="space-y-4 border-t pt-6">
            <div>
              <h3 className="text-sm font-semibold">Step 2 — Webhook</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Create a webhook in Linear pointing to the URL below (resource type: Issues).
                After Linear shows you the signing secret, paste it here.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>Your webhook URL</Label>
              <div className="flex gap-2">
                <Input
                  value={webhookUrl}
                  readOnly
                  className="flex-1 font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(webhookUrl);
                    toast.success("Copied to clipboard.");
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>

            <form action={saveSecretAction} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="webhookSecret">Signing secret</Label>
                <Input
                  id="webhookSecret"
                  name="webhookSecret"
                  type="password"
                  placeholder="Paste the secret from Linear…"
                />
              </div>

              {saveSecretState.status === "error" && (
                <p className="text-xs text-destructive">{saveSecretState.message}</p>
              )}

              <Button type="submit" disabled={saveSecretPending}>
                {saveSecretPending ? "Saving…" : "Save secret"}
              </Button>
            </form>
          </section>
        )}
      </div>
    );
  }
  ```

- [ ] **3. Write `src/app/(app)/settings/page.tsx`**
  ```tsx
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
          hasExistingConfig={!!config?.linearApiKey}
          maskedApiKey={maskedApiKey}
        />
      </div>
    );
  }
  ```

- [ ] **4. Add Settings link to the app shell nav**

  In `src/components/app-shell.tsx`, import `Link` and `Settings` icon, then add a link alongside the existing nav items:
  ```tsx
  import Link from "next/link";
  import { Settings } from "lucide-react";

  // Inside the header <div>, alongside other items:
  <Link
    href="/settings"
    className="flex items-center gap-1.5 text-sm text-nav-foreground/70
               hover:text-nav-foreground transition-colors"
  >
    <Settings className="w-4 h-4" />
    Settings
  </Link>
  ```

- [ ] **5. Verify the full settings flow**
  ```bash
  pnpm dev
  ```
  Sign in as `admin@acme.test` (org admin role required).
  - Navigate to `/settings`.
  - Enter a valid Linear API key → click "Load teams" → team list appears as a select dropdown.
  - Select a team → click "Save configuration" → success toast fires.
  - The webhook section (Step 2) appears with the org-specific webhook URL.
  - Copy the webhook URL, create a webhook in Linear pointing to it (resource type: Issues).
  - Paste the signing secret → click "Save secret" → success toast fires.

- [ ] **6. Verify non-admins cannot access settings**
  - Sign in as `member@acme.test` (org member role, not admin).
  - Navigate to `/settings`.
  - Expected: thrown `AuthError` caught by the route's `error.tsx`, showing an access-denied message.

- [ ] **7. Verify API key is masked on page reload**
  - Reload `/settings` after saving a config.
  - The API key field placeholder should show `lin_api_...last4`, not the full key.

- [ ] **8. Commit**
  ```bash
  git add src/server/actions/settings.ts \
          src/components/settings/linear-settings-form.tsx \
          src/app/\(app\)/settings/page.tsx \
          src/components/app-shell.tsx
  git commit -m "feat: Linear settings page — per-org API key, team selection, webhook URL + secret"
  ```

---

## Security notes (mention in Loom)

- **API keys in plain text** — acceptable for the brief. Production would use a secrets manager (AWS Secrets Manager, HashiCorp Vault) or column-level envelope encryption.
- **Full key never sent to client** — the settings page shows a masked version (`lin_api_...last4`). The server action re-reads from DB when needed.
- **Webhook secret is org-specific** — each org's webhook is verified with their own secret. One org's compromised secret does not affect other orgs.
- **Org admin only** — `requireOrgAdmin()` ensures only admins can configure the integration; members cannot.

---

## Playwright note
The settings flow is not E2E tested in Phase 12 (it requires a live Linear account to load teams). The manual verification steps above are the acceptance test for this phase.

---

- [ ] **Phase 7a complete** ✓