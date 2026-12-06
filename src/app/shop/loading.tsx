export default function Loading() {
  return (
    <div className="p-4 sm:p-6 animate-pulse space-y-4" aria-label="Loading ticket shop">
      <div className="h-8 w-40 rounded-lg bg-surface-container" />
      <div className="h-24 rounded-3xl bg-surface-container" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-44 rounded-3xl bg-surface-container" />
        <div className="h-44 rounded-3xl bg-surface-container" />
        <div className="h-44 rounded-3xl bg-surface-container" />
      </div>
    </div>
  );
}
