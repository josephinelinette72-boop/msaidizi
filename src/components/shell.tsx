"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

const LINKS = [
  ["/", "This week"],
  ["/settings", "Settings"],
] as const;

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
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 md:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-lg bg-brand-600 text-xs font-bold text-white">M</span>
            <span className="text-sm font-semibold tracking-tight text-stone-900">Msaidizi</span>
            <span className="hidden text-sm text-stone-400 sm:inline">Kisumu Central</span>
          </Link>
          <nav className="flex items-center gap-1">
            {LINKS.map(([href, label]) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${active ? "bg-brand-50 text-brand-700" : "text-stone-600 hover:text-stone-900"}`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
          <button type="button" onClick={logout} className="ml-auto text-sm font-medium text-stone-500 hover:text-stone-900">
            Log out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8">{children}</main>
    </div>
  );
}
