import Nav from "@/components/Nav";

export default function AppsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Nav />
      <div className="md:pl-56">
        <main className="mx-auto max-w-5xl px-4 pt-6 pb-24 md:px-8 md:pb-8">{children}</main>
      </div>
    </>
  );
}
