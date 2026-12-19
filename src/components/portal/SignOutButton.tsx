"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";

import { signOut } from "@/app/portal/sign-in/actions";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export function SignOutButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="outline" disabled={pending} aria-busy={pending} onClick={() => startTransition(() => signOut())} className="h-10 rounded-full px-5">
      {pending ? <><Spinner /> Signing out…</> : <><LogOut /> Sign out</>}
    </Button>
  );
}
