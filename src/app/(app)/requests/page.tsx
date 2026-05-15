import { requireOrg } from "@/lib/auth";

export default async function RequestsPage() {
  const { orgId } = await requireOrg();
  return (
    <div className="p-6">
      <p className="text-muted-foreground text-sm">
        Requests for org <code className="font-mono text-xs">{orgId}</code> — coming in Phase 5.
      </p>
    </div>
  );
}
