import { LinearClient } from "@linear/sdk";
import { getOrgLinearConfig } from "./org-linear-config";

export type CreateIssueInput = {
  title:       string;
  description: string;
  category:    "BUG" | "FEATURE" | "QUESTION" | "OTHER";
};

export type CreateIssueResult = {
  id:         string;  // GraphQL UUID — stored as linearIssueId
  identifier: string;  // "ENG-42"   — stored as linearIdentifier
  url:        string;
};

/**
 * Returns null if the org has no Linear config (silently skipped).
 * Throws on SDK / network errors so the caller can log and continue.
 */
export async function createLinearIssue(
  orgId: string,
  input: CreateIssueInput,
): Promise<CreateIssueResult | null> {
  const config = await getOrgLinearConfig(orgId);
  if (!config?.linearApiKey || !config?.linearTeamId) {
    return null;
  }

  const client = new LinearClient({ apiKey: config.linearApiKey });

  const description = [
    `**Submitted via Request Hub**`,
    ``,
    `- **Category:** ${input.category}`,
    ``,
    `---`,
    ``,
    input.description,
  ].join("\n");

  const result = await client.createIssue({
    teamId:      config.linearTeamId,
    title:       input.title,
    description,
  });

  if (!result.success || !result.issue) {
    throw new Error("Linear createIssue returned an unsuccessful response");
  }

  // result.issue is itself a Promise — must await twice.
  const issue = await result.issue;
  return {
    id:         issue.id,
    identifier: issue.identifier,
    url:        issue.url,
  };
}

/**
 * Fetch teams for the provided API key so the org can pick one in settings.
 */
export async function fetchLinearTeams(
  apiKey: string,
): Promise<{ id: string; key: string; name: string }[]> {
  const client = new LinearClient({ apiKey });
  const teams  = await client.teams();
  return teams.nodes.map((t) => ({ id: t.id, key: t.key, name: t.name }));
}