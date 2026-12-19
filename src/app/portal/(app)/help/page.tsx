import { MessageCircle } from "lucide-react";

import { PageContainer, PageHeader } from "@/components/portal/PageHeader";
import { ProductQuestionBox } from "@/components/portal/ProductQuestionBox";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteConfig } from "@/lib/site-config";
import { cn } from "@/lib/utils";

export default function HelpPage() {
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Help" description="Questions about how Is It Real works. To check a message or link, use Check something instead." />
      <Card>
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="text-base">Ask a question</CardTitle>
          <CardDescription>Answers come from the product guide, not from a live check.</CardDescription>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          <ProductQuestionBox />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
          <div className="flex-1">
            <p className="text-sm font-medium">Prefer WhatsApp?</p>
            <p className="text-sm text-muted-foreground">Forward anything to Ava and get an answer in the chat.</p>
          </div>
          <a href={siteConfig.whatsappUrl} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-full px-5")}>
            <MessageCircle /> Message Ava
          </a>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
