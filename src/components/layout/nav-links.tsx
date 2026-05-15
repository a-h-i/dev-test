"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  Home,
  Users,
  Building2,
  BookOpen,
  FileText,
  Settings,
} from "lucide-react";

const NAV_LINKS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/community", label: "Community", Icon: Users },
  { href: "/company", label: "Company", Icon: Building2 },
  { href: "/resources", label: "Resources", Icon: BookOpen },
  { href: "/requests", label: "Requests", Icon: FileText },
  { href: "/settings", label: "Settings", Icon: Settings },
] as const;

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav className="hidden md:flex items-center gap-1">
      {NAV_LINKS.map(({ href, label, Icon }) => {
        const isActive =
          href === "/requests" || href === "/settings"
            ? pathname.startsWith(href)
            : pathname === href;
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1 text-sm font-medium rounded-sm transition-colors relative",
              "text-white/70 hover:text-white hover:bg-white/10",
              isActive && "text-white",
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
            {isActive && (
              <span className="absolute -bottom-[13px] left-0 right-0 h-[2px] bg-white rounded-full" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
