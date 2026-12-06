export default function Loading() {
  return (
    <div className="p-4 sm:p-6 animate-pulse space-y-4" aria-label="Loading fellowships">
      <div className="h-8 w-56 rounded-lg bg-surface-container" />
      <div className="h-4 w-80 max-w-full rounded bg-surface-container" />
      <div className="space-y-4">
        <div className="h-32 rounded-3xl bg-surface-container" />
        <div className="h-32 rounded-3xl bg-surface-container" />
        <div className="h-32 rounded-3xl bg-surface-container" />
      </div>
    </div>
  );
}
