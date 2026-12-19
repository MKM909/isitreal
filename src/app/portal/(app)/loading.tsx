import { PageContainer } from "@/components/portal/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";

export default function PortalLoading() {
  return (
    <PageContainer>
      <div aria-busy="true" aria-label="Loading">
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
        <div className="mt-8 space-y-3">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      </div>
    </PageContainer>
  );
}
