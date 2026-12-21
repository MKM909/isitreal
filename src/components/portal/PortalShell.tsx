"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransition } from "react";
import {
  BellRing,
  ChevronsUpDown,
  CircleHelp,
  FolderClock,
  Globe,
  LogOut,
  MessageCircle,
  Plus,
  ScanSearch,
  Settings,
  Users,
} from "lucide-react";

import { signOut } from "@/app/portal/sign-in/actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { sitePath } from "@/lib/site-config";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { siteConfig } from "@/lib/site-config";

export interface PortalUser {
  name: string;
  email: string;
}

const MAIN_NAV = [
  { href: "/portal", label: "Check something", icon: ScanSearch, exact: true },
  { href: "/portal/cases", label: "Cases", icon: FolderClock },
  { href: "/portal/alerts", label: "Family alerts", icon: BellRing },
  { href: "/portal/contacts", label: "Trusted contacts", icon: Users },
] as const;

const MORE_NAV = [
  { href: "/portal/settings", label: "Settings", icon: Settings },
  { href: "/portal/help", label: "Help", icon: CircleHelp },
] as const;

function titleFor(pathname: string) {
  if (pathname === "/portal") return "Check something";
  if (/^\/portal\/cases\/[^/]+/.test(pathname)) return "Case";
  const match = [...MAIN_NAV, ...MORE_NAV].find((item) => pathname.startsWith(item.href) && item.href !== "/portal");
  return match?.label ?? "Portal";
}

export function PortalShell({
  user,
  unreadAlerts,
  defaultOpen,
  children,
}: {
  user: PortalUser;
  unreadAlerts: number;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={defaultOpen}>
        <AppSidebar user={user} unreadAlerts={unreadAlerts} pathname={pathname} />
        <SidebarInset className="min-w-0 md:bg-background">
          <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-border/70 bg-background/85 px-3 backdrop-blur-md sm:px-4 md:rounded-t-xl">
            <SidebarTrigger className="size-9 md:size-8" />
            <Separator orientation="vertical" className="mx-1 h-4 data-[orientation=vertical]:self-center" />
            <span className="truncate text-sm font-medium text-foreground">{titleFor(pathname)}</span>
            {pathname !== "/portal" && (
              <Link href="/portal" className={cn(buttonVariants({ size: "sm" }), "ml-auto h-8 rounded-full px-3")}>
                <Plus /> <span>New check</span>
              </Link>
            )}
          </header>
          <div className="flex-1">{children}</div>
        </SidebarInset>
      </SidebarProvider>
      <Toaster position="top-center" richColors closeButton />
    </TooltipProvider>
  );
}

function AppSidebar({ user, unreadAlerts, pathname }: { user: PortalUser; unreadAlerts: number; pathname: string }) {
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  const isActive = (href: string, exact = false) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/portal" onClick={closeOnMobile} />} tooltip="Is It Real?">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white ring-1 ring-sidebar-border">
                <Image src={sitePath("/paidup_icon.svg")} alt="" width={22} height={18} className="h-[18px] w-auto" />
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate text-sm font-semibold">Is It Real?</span>
                <span className="truncate text-xs text-muted-foreground">Your private portal</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Checks</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {MAIN_NAV.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    isActive={isActive(item.href, "exact" in item && item.exact)}
                    tooltip={item.label}
                    render={<Link href={item.href} onClick={closeOnMobile} />}
                    className="h-9 md:h-8"
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                  {item.href === "/portal/alerts" && unreadAlerts > 0 && (
                    <SidebarMenuBadge className="rounded-full bg-amber-100 text-amber-900 peer-data-active/menu-button:text-amber-900">
                      {unreadAlerts > 9 ? "9+" : unreadAlerts}
                    </SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Account</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {MORE_NAV.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    isActive={isActive(item.href)}
                    tooltip={item.label}
                    render={<Link href={item.href} onClick={closeOnMobile} />}
                    className="h-9 md:h-8"
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip="Message Ava on WhatsApp"
                  render={<a href={siteConfig.whatsappUrl} target="_blank" rel="noopener noreferrer" />}
                  className="h-9 md:h-8"
                >
                  <MessageCircle />
                  <span>Message Ava on WhatsApp</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <UserMenu user={user} />
      </SidebarFooter>
    </Sidebar>
  );
}

function initials(user: PortalUser) {
  const source = user.name.trim() || user.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function UserMenu({ user }: { user: PortalUser }) {
  const { isMobile } = useSidebar();
  const [signingOut, startSignOut] = useTransition();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />}>
            <Avatar className="size-8 rounded-lg">
              <AvatarFallback className="rounded-lg bg-[#2f2d2d] text-xs font-semibold text-white">{initials(user)}</AvatarFallback>
            </Avatar>
            <span className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{user.name || "Your account"}</span>
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            </span>
            <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" sideOffset={6} className="min-w-56">
            <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{user.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem render={<Link href="/portal/settings" />}>
              <Settings /> Settings
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link href="/" />}>
              <Globe /> Back to website
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={signingOut}
              closeOnClick={false}
              onClick={() => startSignOut(() => signOut())}
            >
              {signingOut ? <Spinner /> : <LogOut />}
              {signingOut ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
