import Link from "next/link";
import { SearchX } from "lucide-react";

import { PageContainer } from "@/components/portal/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default function CaseNotFound() {
  return (
    <PageContainer>
      <Empty className="rounded-2xl border border-dashed bg-card py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon"><SearchX /></EmptyMedia>
          <EmptyTitle>Case not found</EmptyTitle>
          <EmptyDescription>It may have been deleted, or it belongs to another account.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link href="/portal/cases" className={buttonVariants()}>Back to your cases</Link>
        </EmptyContent>
      </Empty>
    </PageContainer>
  );
}
