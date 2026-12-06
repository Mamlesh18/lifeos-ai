"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { APPS } from "@/lib/apps";
import Icon, { type IconName } from "./Icon";

const ITEMS: { href: string; name: string; icon: IconName }[] = [{ href: "/", name: "Today", icon: "home" }, ...APPS];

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
      {/* Desktop: dark sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-side px-3 py-5 text-side-ink md:flex">
        <Link href="/" className="mb-8 flex items-center gap-2.5 px-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-sm font-bold text-white">L</span>
          <span className="text-[15px] font-semibold tracking-tight text-white">LifeOS</span>
        </Link>
        <div className="px-3 pb-2 text-[10px] font-semibold tracking-[0.12em] text-[#5b6b84] uppercase">Workspace</div>
        <nav className="flex flex-col gap-0.5">
          {ITEMS.map((it) => {
            const on = isActive(pathname, it.href);
            return (
              <Link
                key={it.href}
                href={it.href}
                className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                  on ? "bg-white/[0.07] font-medium text-white" : "hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                {on && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-[#34d399]" />}
                <Icon name={it.icon} size={18} className={on ? "text-[#34d399]" : "text-[#7c8aa3] group-hover:text-side-ink"} />
                {it.name}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto border-t border-side-line pt-3">
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-[#7c8aa3] transition hover:bg-white/[0.04] hover:text-white">
            <Icon name="logout" size={18} />
            Log out
          </button>
        </div>
      </aside>

      {/* Phone: bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {ITEMS.map((it) => {
          const on = isActive(pathname, it.href);
          return (
            <Link
              key={it.href}
              href={it.href}
              className={`flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] ${on ? "font-semibold text-accent" : "text-muted"}`}
            >
              <Icon name={it.icon} size={21} strokeWidth={on ? 2 : 1.75} />
              {it.name}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
