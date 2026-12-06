import Nav from "@/components/Nav";

export default function AppsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Nav />
      <div className="md:pl-60">
        <main className="mx-auto max-w-6xl px-4 pt-5 pb-28 md:px-10 md:pt-8 md:pb-12">{children}</main>
      </div>
    </>
  );
}
