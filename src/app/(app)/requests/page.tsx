import { requireOrg } from "@/lib/auth";
import { tenantRequests } from "@/lib/tenant";
import { HeroBanner } from "@/components/requests/hero-banner";
import { RequestGrid } from "@/components/requests/request-grid";
import { FileText, Plus } from "lucide-react";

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

      {/* Create Request */}
      <section className="mb-8">
        <h2 className="text-base font-semibold mb-3">Create Request</h2>
        <div className="inline-flex flex-col items-center gap-1 p-3 border border-border
                        rounded-lg bg-card hover:bg-muted/50 transition-colors cursor-pointer w-28">
          <div className="w-8 h-8 rounded bg-muted flex items-center justify-center relative">
            <FileText className="w-4 h-4 text-muted-foreground" />
            <Plus className="w-3 h-3 absolute -top-1 -right-1 text-foreground" />
          </div>
          <span className="text-xs font-medium">New Request</span>
        </div>
      </section>

      {/* All Requests */}
      <section>
        <h2 className="text-base font-semibold mb-4">All Requests</h2>
        <RequestGrid requests={serialized} />
      </section>
    </div>
  );
}
