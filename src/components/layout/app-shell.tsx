import Image from "next/image";
import Link from "next/link";
import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import { MessageSquare, Bell } from "lucide-react";
import { NavLinks } from "./nav-links";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)]">
      <header
        className="flex items-center justify-between px-6 h-14 shrink-0 border-b border-white/[0.06]"
        style={{ backgroundColor: "var(--nav-background)" }}
      >
        {/* Left: logo + nav links */}
        <div className="flex items-center gap-6">
          <Link href="/requests" className="shrink-0">
            <Image src="/logo.svg" alt="Logo" width={24} height={24} priority />
          </Link>
          <NavLinks />
        </div>

        {/* Right: icons + org switcher + user */}
        <div className="flex items-center gap-3">
          <button
            aria-label="Messages"
            className="text-white/70 hover:text-white transition-colors"
          >
            <MessageSquare className="w-5 h-5" />
          </button>
          <button
            aria-label="Notifications"
            className="text-white/70 hover:text-white transition-colors"
          >
            <Bell className="w-5 h-5" />
          </button>
          <OrganizationSwitcher
            hidePersonal
            afterSelectOrganizationUrl="/requests"
            afterCreateOrganizationUrl="/requests"
            appearance={{
              elements: {
                organizationSwitcherTrigger:
                  "text-white/80 hover:text-white hover:bg-white/10 rounded px-2 py-1 text-sm",
                organizationSwitcherTriggerIcon: "text-white/60",
              },
            }}
          />
          <UserButton />
        </div>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}
