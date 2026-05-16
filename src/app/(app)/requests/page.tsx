import { requireOrg } from "@/lib/auth";
import { tenantRequests } from "@/lib/tenant";
import { HeroBanner } from "@/components/requests/hero-banner";
import { NewRequestTrigger } from "@/components/requests/new-request-trigger";
import { RequestListRealtime } from "@/components/requests/request-list-realtime";

export default async function RequestsPage() {
  const { orgId } = await requireOrg();
  const requests = await tenantRequests(orgId).list();

  const serialized = requests.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
    description: r.description,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    linearIdentifier: r.linearIdentifier,
  }));

  return (
    <div className="px-6 py-8 max-w-7xl mx-auto">
      <HeroBanner />

      <section className="mb-8">
        <h2 className="text-base font-semibold mb-3">Create Request</h2>
        <NewRequestTrigger />
      </section>

      <section>
        <RequestListRealtime orgId={orgId} initial={serialized} />
      </section>
    </div>
  );
}
