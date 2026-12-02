"use client";

import {
  CalendarRange,
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import logoImg from "@/assets/logo.png";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const SIDEBAR_STORAGE_KEY = "pcreme_admin_sidebar_hidden";
const SIDEBAR_EVENT = "pcreme-admin-sidebar-change";

function subscribeSidebar(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(SIDEBAR_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(SIDEBAR_EVENT, onStoreChange);
  };
}

function getSidebarHiddenSnapshot(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function getSidebarHiddenServerSnapshot(): boolean {
  return false;
}

const NAV = [
  { href: "/admin", label: "Ringkasan", icon: LayoutDashboard },
  { href: "/admin/kasir", label: "Kasir", icon: Store },
  { href: "/admin/pesanan", label: "Pesanan", icon: ClipboardList },
  { href: "/admin/rekap", label: "Rekap", icon: Printer },
  { href: "/admin/periode", label: "Periode", icon: CalendarRange },
  { href: "/admin/menu", label: "Menu", icon: UtensilsCrossed },
];

export function AdminShell({ email, children }: { email: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const sidebarHidden = useSyncExternalStore(
    subscribeSidebar,
    getSidebarHiddenSnapshot,
    getSidebarHiddenServerSnapshot,
  );

  function setSidebarHidden(hidden: boolean) {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(hidden));
    } catch {
      // Abaikan jika localStorage diblokir browser
    }
    window.dispatchEvent(new Event(SIDEBAR_EVENT));
  }

  const aktif = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  async function keluar() {
    const { error } = await createClient().auth.signOut();
    if (error) {
      toast.error(error.message);
      return;
    }
    router.replace("/admin/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen flex-1 flex-col md:flex-row">
      {/* Sidebar (desktop & tablet) */}
      <aside
        className={cn(
          "no-print hidden w-56 shrink-0 flex-col border-r bg-sidebar p-4",
          !sidebarHidden && "md:flex",
        )}
      >
        <div className="mb-6 flex items-center justify-between gap-2">
          <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E9DDCE] bg-[#F5E1BE]">
              <Image
                src={logoImg}
                alt="Logo Resmi P'crème"
                width={36}
                height={36}
                className="h-full w-full object-contain"
              />
            </span>
            <span className="truncate font-heading text-xl font-bold text-primary">
              P&apos;crème <span className="text-sm font-medium text-muted-foreground">admin</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarHidden(true)}
            aria-label="Sembunyikan sidebar"
            title="Sembunyikan sidebar"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            <PanelLeftClose className="size-4" aria-hidden />
          </button>
        </div>
        <nav aria-label="Menu admin" className="flex flex-1 flex-col gap-1">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={aktif(href) ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
                aktif(href) ? "bg-sidebar-accent text-sidebar-accent-foreground" : "hover:bg-muted",
              )}
            >
              <Icon className="size-4" aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        <div className="space-y-2 border-t pt-3">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            <ExternalLink className="size-4" aria-hidden /> Form pelanggan
          </a>
          <p className="truncate text-xs text-muted-foreground" title={email}>
            {email}
          </p>
          <button
            type="button"
            onClick={keluar}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-muted"
          >
            <LogOut className="size-4" aria-hidden /> Keluar
          </button>
        </div>
      </aside>

      {/* Topbar (mobile) */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:hidden">
        <Link href="/admin" className="flex items-center gap-2 font-heading text-lg font-bold text-primary">
          <span className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E9DDCE] bg-[#F5E1BE]">
            <Image
              src={logoImg}
              alt="Logo Resmi P'crème"
              width={32}
              height={32}
              className="h-full w-full object-contain"
            />
          </span>
          <span>P&apos;crème admin</span>
        </Link>
        <button
          type="button"
          onClick={keluar}
          className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium"
        >
          <LogOut className="size-4" aria-hidden /> Keluar
        </button>
      </header>

      <main className="min-w-0 flex-1 p-4 pb-24 md:p-6 md:pb-6">
        {sidebarHidden && (
          <div className="no-print mb-4 hidden md:flex">
            <button
              type="button"
              onClick={() => setSidebarHidden(false)}
              aria-label="Tampilkan sidebar"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-2xs transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              <PanelLeftOpen className="size-4 text-primary" aria-hidden />
              Tampilkan Menu
            </button>
          </div>
        )}
        {children}
      </main>

      {/* Bottom nav (mobile) */}
      <nav
        aria-label="Menu admin"
        className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t bg-background/95 backdrop-blur md:hidden"
      >
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={aktif(href) ? "page" : undefined}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium",
              aktif(href) ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="size-4.5" aria-hidden />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
