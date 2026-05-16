import { requireSuperAdmin } from "@/lib/auth";
import { allTenantsRequests } from "@/lib/admin";
import { RequestTable } from "@/components/admin/request-table";
import { startImpersonationAction } from "@/server/actions/impersonation";

const KNOWN_ORGS = [
  { id: process.env.SEED_ACME_ORG_ID   ?? "", name: "Acme Inc." },
  { id: process.env.SEED_GLOBEX_ORG_ID ?? "", name: "Globex Corp." },
].filter((o) => o.id);

function orgName(orgId: string) {
  return KNOWN_ORGS.find((o) => o.id === orgId)?.name ?? orgId;
}

export default async function AdminPage() {
  await requireSuperAdmin();
  const requests = await allTenantsRequests.list();

  const rows = requests.map((r) => ({
    id:               r.id,
    orgId:            r.orgId,
    orgName:          orgName(r.orgId),
    title:            r.title,
    category:         r.category,
    status:           r.status,
    createdAt:        r.createdAt.toISOString(),
    linearIdentifier: r.linearIdentifier,
  }));

  return (
    <div className="px-6 py-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-lg font-semibold">Admin — All Requests</h1>
        <div className="flex gap-2">
          {KNOWN_ORGS.map((org) => (
            <form key={org.id} action={startImpersonationAction.bind(null, org.id)}>
              <button
                type="submit"
                className="text-xs px-2.5 py-1 border rounded-md hover:bg-muted transition-colors"
              >
                View as {org.name}
              </button>
            </form>
          ))}
        </div>
      </div>
      <RequestTable rows={rows} orgs={KNOWN_ORGS} />
    </div>
  );
}
