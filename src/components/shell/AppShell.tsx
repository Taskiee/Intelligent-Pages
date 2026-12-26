"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, CalendarCheck, ChevronLeft, CircleHelp, Clock, Ellipsis, Folder, Gamepad2, Heart, Layers, LayoutTemplate, Library, LogOut, Menu as MenuIcon, NotebookPen, PenLine, Settings, Share2, Signature, X, MonitorPlay, type LucideIcon } from "lucide-react";
import Menu, { MenuItem } from "@/components/ui/Menu";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { ProgressChip } from "@/components/progress/ProgressPage";
import { useLook } from "@/hooks/useLook";
import { useReview } from "@/hooks/useReview";
import { forgetOffline } from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import Backdrop from "./Backdrop";
import Bell from "./Bell";
import { useWorkspace } from "./Workspace";

type Item = { href: string; label: string; icon: LucideIcon };
const READING: Item[] = [
  { href: "/library", label: "Library", icon: Library },
  { href: "/recent", label: "Recent books", icon: Clock },
  { href: "/collections", label: "Collections", icon: Folder },
  { href: "/favorites", label: "Favorites", icon: Heart },
  { href: "/planner", label: "Planner", icon: CalendarCheck },
  { href: "/study", label: "YouStudy", icon: MonitorPlay },
  { href: "/notes", label: "Notes", icon: NotebookPen },
  { href: "/quiz", label: "Quiz", icon: CircleHelp },
  { href: "/cards", label: "Cards", icon: Layers },
  { href: "/arcade", label: "Arcade", icon: Gamepad2 },
  { href: "/sketch", label: "Sketch board", icon: PenLine },
  { href: "/share", label: "Share", icon: Share2 },
  { href: "/settings", label: "Settings", icon: Settings },
];
/** The sketch area has its own menu, because it holds many boards. */
const SKETCH: Item[] = [
  { href: "/sketch", label: "Whiteboards", icon: Signature },
  { href: "/sketch/recent", label: "Recent whiteboards", icon: Clock },
  { href: "/sketch/favorites", label: "Favorites", icon: Heart },
  { href: "/sketch/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/library", label: "Library", icon: Library },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { person } = useWorkspace();
  const { due } = useReview();
  const { look } = useLook();
  const backdrop = look.background !== "plain";
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [pathname]);

  const sketching = pathname.startsWith("/sketch");
  const items = sketching ? SKETCH : READING;
  const title = items.find((i) => i.href === pathname)?.label ?? (pathname === "/progress" ? "Your progress" : null) ?? "Voice Book Reader";
  const home = pathname === "/library";

  async function signOut() {
    await createClient().auth.signOut();
    await forgetOffline();
    router.push("/login");
    router.refresh();
  }

  const nav = (
    <div className="flex h-full flex-col px-3 pb-4 pt-5">
      <div className="flex items-center justify-between pl-3">
        <Link href="/library" className="flex items-center gap-3 rounded font-semibold"><BookOpen size={20} />Voice Book Reader</Link>
        <button className="btn btn-quiet btn-icon md:hidden" onClick={() => setDrawer(false)} aria-label="Close menu"><X size={19} /></button>
      </div>
      <nav aria-label="Main" className="-mx-1 mt-6 min-h-0 flex-1 space-y-1 overflow-y-auto p-1">
        {items.map(({ href, label, icon: Icon }) => {
          const on = pathname === href;
          // The video page needs a full load, because its security headers differ.
          const To = href === "/study" && !on ? "a" : Link;
          return (
            <To key={label} href={href} aria-current={on ? "page" : undefined} className={cn("flex min-h-10 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors", on ? "bg-raised font-medium text-ink" : "text-muted hover:bg-raised/60 hover:text-ink")}>
              <Icon size={18} className="shrink-0" />{label}{href === "/cards" && due.length > 0 && <span className="ml-auto rounded-full bg-mark px-2 py-0.5 text-xs font-semibold tabular-nums text-[#16212b]" title="To revise today">{due.length}<span className="sr-only"> to revise today</span></span>}
            </To>
          );
        })}
      </nav>
      <div className="mt-4 flex items-center gap-3 border-t border-line px-2 pt-4">
        <Avatar initials={person.initials} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium">{person.name}</p>
          <p className="truncate text-xs text-muted">{person.email}</p>
        </div>
        <Menu label="Account" icon={<Ellipsis size={18} />} panelClass="bottom-11">
          {() => <><MenuItem onClick={() => router.push("/settings")}><Settings size={16} />Settings</MenuItem><MenuItem onClick={signOut}><LogOut size={16} />Sign out</MenuItem></>}
        </Menu>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh">
      <aside className="app-frame hidden w-[248px] shrink-0 border-r border-line bg-panel md:block">{nav}</aside>
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button className="absolute inset-0 bg-black/70" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <aside className="relative h-full w-[280px] max-w-[85vw] border-r border-line bg-panel">{nav}</aside>
        </div>
      )}
      <div className={cn("relative isolate flex min-w-0 flex-1 flex-col", backdrop && "on-backdrop")}>
        <Backdrop />
        <header className={cn("app-frame flex h-16 shrink-0 items-center gap-1 border-b border-line px-3 sm:px-6", backdrop && "bg-canvas/40")}>
          <button className="btn btn-quiet btn-icon md:hidden" onClick={() => setDrawer(true)} aria-label="Open menu"><MenuIcon size={20} /></button>
          {!home && <Link href="/library" className="btn btn-quiet btn-icon hidden sm:inline-flex" aria-label="Back to library" title="Back to library"><ChevronLeft size={19} /></Link>}
          <p className="min-w-0 flex-1 truncate pl-1 text-[17px] font-semibold">{title}</p>
          <ProgressChip />
          <ThemeToggle />
          <Bell />
          <Link href="/settings" aria-label="Your settings" className="ml-2 rounded-full"><Avatar initials={person.initials} /></Link>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}

function Avatar({ initials }: { initials: string }) {
  return <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-on-accent">{initials}</span>;
}

/** Standard page width, heading and action. */
export function Page({ title, intro, action, children, wide }: { title: string; intro?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn("mx-auto px-4 py-7 sm:px-8 sm:py-9", wide ? "max-w-[1400px]" : "max-w-[1120px]")}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight">{title}</h1>
          {intro && <p className="mt-1.5 text-muted">{intro}</p>}
        </div>
        {action}
      </div>
      <div className="mt-8">{children}</div>
    </div>
  );
}
