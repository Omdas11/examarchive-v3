export default function Loading() {
  return (
    <div className="p-4 sm:p-6 animate-pulse space-y-4" aria-label="Loading exam timetable">
      <div className="h-8 w-48 rounded-lg bg-surface-container" />
      <div className="flex gap-2">
        <div className="h-10 w-24 rounded-full bg-surface-container" />
        <div className="h-10 w-24 rounded-full bg-surface-container" />
        <div className="h-10 w-24 rounded-full bg-surface-container" />
      </div>
      <div className="h-28 rounded-3xl bg-surface-container" />
      <div className="h-28 rounded-3xl bg-surface-container" />
    </div>
  );
}
