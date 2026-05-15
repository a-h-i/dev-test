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