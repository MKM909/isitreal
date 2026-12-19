"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";

import { PageContainer } from "@/components/portal/PageHeader";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default function PortalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <PageContainer>
      <Empty className="rounded-2xl border border-dashed bg-card py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
          <EmptyTitle>This page didn’t load</EmptyTitle>
          <EmptyDescription>Something went wrong on our side. Your cases and settings are safe.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => retry()}><RotateCcw /> Try again</Button>
        </EmptyContent>
      </Empty>
    </PageContainer>
  );
}
