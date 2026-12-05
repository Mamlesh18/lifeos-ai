export default function ComingSoon({ title, icon }: { title: string; icon: string }) {
  return (
    <div className="card mt-2 p-10 text-center">
      <div className="text-4xl">{icon}</div>
      <h1 className="mt-3 text-xl font-semibold">{title}</h1>
      <p className="mt-1 text-muted">Coming soon.</p>
    </div>
  );
}
