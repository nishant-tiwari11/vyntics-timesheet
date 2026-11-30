import { Skeleton } from "../../../_components/Skeleton";

export default function Loading() {
  return (
    <div className="grid gap-5" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading the project</span>
      <Skeleton width={200} height={32} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={84} />
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} height={64} />
      ))}
    </div>
  );
}
