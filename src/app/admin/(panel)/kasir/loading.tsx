import { Skeleton } from "@/components/ui/skeleton";

export default function AdminKasirLoading() {
  return (
    <div className="space-y-5" role="status" aria-label="Memuat sistem kasir">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Skeleton className="h-10 w-56 rounded-xl" />
        <Skeleton className="h-11 w-72 rounded-2xl" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Skeleton className="h-96 rounded-3xl" />
        <Skeleton className="hidden h-96 rounded-3xl lg:block" />
      </div>
    </div>
  );
}
