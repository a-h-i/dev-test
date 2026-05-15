import { getImpersonatedOrgId } from "@/lib/impersonation";
import { stopImpersonationAction } from "@/server/actions/impersonation";

export async function ImpersonationBanner() {
  const orgId = await getImpersonatedOrgId();
  if (!orgId) return null;

  return (
    <div className="bg-amber-100 border-b border-amber-200 px-6 py-2 flex items-center justify-between text-sm">
      <span className="text-amber-900 font-medium">
        Viewing as org: <code className="font-mono text-xs bg-amber-200/60 px-1 py-0.5 rounded">{orgId}</code>
      </span>
      <form action={stopImpersonationAction}>
        <button
          type="submit"
          className="text-amber-700 underline underline-offset-2 hover:text-amber-900 transition-colors"
        >
          Stop viewing
        </button>
      </form>
    </div>
  );
}
