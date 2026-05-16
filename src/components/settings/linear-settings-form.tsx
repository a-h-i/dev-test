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
  maskedApiKey: string | null;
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
    useActionState<FetchTeamsState, FormData>(fetchLinearTeamsAction, { status: "idle" });

  const [saveConfigState, saveConfigAction, savePending] =
    useActionState<SaveApiConfigState, FormData>(saveLinearApiConfigAction, { status: "idle" });

  const [saveSecretState, saveSecretAction, saveSecretPending] =
    useActionState<SaveWebhookSecretState, FormData>(
      saveLinearWebhookSecretAction,
      { status: "idle" },
    );

  useEffect(() => {
    if (saveConfigState.status === "success") toast.success("Linear configuration saved.");
  }, [saveConfigState.status]);

  useEffect(() => {
    if (saveSecretState.status === "success") toast.success("Webhook secret saved.");
  }, [saveSecretState.status]);

  const teams = teamsState.status === "success" ? teamsState.teams : [];
  const showWebhookSection = hasExistingConfig || saveConfigState.status === "success";

  return (
    <div className="space-y-8">
      {/* Step 1: API key + team */}
      <section className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold">Step 1 — API key &amp; team</h3>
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
                onValueChange={(v) => setSelectedTeamId(v ?? "")}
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