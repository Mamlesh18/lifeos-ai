import Link from "next/link";
import { APPS } from "@/lib/apps";

export default function Home() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Hello 👋</h1>
      <p className="mt-1 text-muted">What are we tracking today?</p>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {APPS.map((app) => (
          <Link key={app.href} href={app.href} className="card p-5 transition hover:border-accent">
            <div className="text-3xl">{app.icon}</div>
            <div className="mt-3 text-lg font-medium">{app.name}</div>
            <div className="text-sm text-muted">{app.blurb}</div>
          </Link>
        ))}
      </div>
    </>
  );
}
