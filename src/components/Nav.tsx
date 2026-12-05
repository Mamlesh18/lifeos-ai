"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { APPS } from "@/lib/apps";

const ITEMS = [{ href: "/", name: "Home", icon: "🏠" }, ...APPS];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      {/* Desktop: sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col border-r border-line bg-card p-4 md:flex">
        <div className="mb-6 px-2 text-xl font-semibold">LifeOS</div>
        <nav className="flex flex-col gap-1">
          {ITEMS.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 ${
                isActive(pathname, it.href) ? "bg-hover font-medium text-accent" : "hover:bg-hover"
              }`}
            >
              <span>{it.icon}</span>
              {it.name}
            </Link>
          ))}
        </nav>
        <button onClick={logout} className="mt-auto px-3 py-2 text-left text-sm text-muted hover:text-ink">
          Log out
        </button>
      </aside>

      {/* Phone: bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        {ITEMS.map((it) => (
          <Link
            key={it.href}
            href={it.href}
            className={`flex flex-1 flex-col items-center py-2 text-xs ${
              isActive(pathname, it.href) ? "font-medium text-accent" : "text-muted"
            }`}
          >
            <span className="text-lg">{it.icon}</span>
            {it.name}
          </Link>
        ))}
      </nav>
    </>
  );
}
