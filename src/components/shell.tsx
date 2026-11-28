"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

const LINKS = [
  ["/", "Dashboard"],
  ["/assistant", "Assistant"],
  ["/studio", "Content Studio"],
  ["/news", "News brief"],
  ["/drafts", "Post drafts"],
  ["/share-pack", "Volunteer share pack"],
  ["/comments", "Comments & rumours"],
  ["/calendar", "Calendar & Events"],
  ["/cases", "Cases"],
  ["/network", "Groups & Pages"],
  ["/playbook", "Reach Playbook"],
  ["/settings", "Campaign Profile"],
];

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  if (pathname === "/login") return <>{children}</>;

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-brand-900 text-brand-50 md:w-64 md:shrink-0">
        <div className="px-4 py-4 md:py-6">
          <p className="text-sm font-semibold tracking-tight">Kisumu Central / Campaign Console</p>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-3 md:flex-col md:overflow-visible md:px-3 md:pb-4">
          {LINKS.map(([href, label]) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium md:w-full ${
                  active ? "bg-white/15 text-white" : "text-brand-100 hover:bg-white/10"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="px-3 pb-4">
          <button type="button" className="btn-ghost w-full bg-white/95" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}
