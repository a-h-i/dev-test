import Image from "next/image";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { ImpersonationBanner } from "./impersonation-banner";

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)]">
      <header
        className="flex items-center justify-between px-6 h-14 shrink-0 border-b border-white/[0.06]"
        style={{ backgroundColor: "var(--nav-background)" }}
      >
        <div className="flex items-center gap-3">
          <Link href="/admin" className="shrink-0">
            <Image src="/logo.svg" alt="Logo" width={24} height={24} priority />
          </Link>
          <span className="text-sm font-semibold text-white/90 tracking-wide">
            Admin
          </span>
        </div>
        <UserButton />
      </header>

      <ImpersonationBanner />
      <main className="flex-1">{children}</main>
    </div>
  );
}
