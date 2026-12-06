export default function Loading() {
  return (
    <div className="p-4 sm:p-6 animate-pulse space-y-4" aria-label="Loading about page">
      <div className="h-8 w-48 rounded-lg bg-surface-container" />
      <div className="space-y-2">
        <div className="h-4 w-full rounded bg-surface-container" />
        <div className="h-4 w-11/12 rounded bg-surface-container" />
        <div className="h-4 w-3/4 rounded bg-surface-container" />
      </div>
      <div className="h-24 rounded-3xl bg-surface-container" />
      <div className="h-24 rounded-3xl bg-surface-container" />
    </div>
  );
}
