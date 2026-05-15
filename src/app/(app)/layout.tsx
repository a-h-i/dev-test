import { requireOrg } from "@/lib/auth";
import { AppShell } from "@/components/layout/app-shell";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireOrg();
  return <AppShell>{children}</AppShell>;
}
