"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, BookOpen, ChevronLeft, CircleHelp, Clock, Ellipsis, Focus, Heart, Layers, LayoutTemplate, Library, LogOut, Menu as MenuIcon, NotebookPen, PenLine, Settings, Signature, X, type LucideIcon } from "lucide-react";
import Menu, { MenuItem } from "@/components/ui/Menu";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { useNotices } from "@/hooks/useNotices";
import { useReview } from "@/hooks/useReview";
import { forgetOffline } from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/when";
import { useWorkspace } from "./Workspace";

type Item = { href: string; label: string; icon: LucideIcon };
const READING: Item[] = [
  { href: "/library", label: "Library", icon: Library },
  { href: "/recent", label: "Recent books", icon: Clock },
  { href: "/favorites", label: "Favorites", icon: Heart },
  { href: "/focus", label: "Focus mode", icon: Focus },
  { href: "/notes", label: "Notes", icon: NotebookPen },
  { href: "/quiz", label: "Quiz", icon: CircleHelp },
  { href: "/cards", label: "Cards", icon: Layers },
  { href: "/sketch", label: "Sketch board", icon: PenLine },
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
  const { notices, unread, markRead, clear } = useNotices();
  const { due } = useReview();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [pathname]);

  const sketching = pathname.startsWith("/sketch");
  const items = sketching ? SKETCH : READING;
  const title = items.find((i) => i.href === pathname)?.label ?? "Voice Book Reader";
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
          return (
            <Link key={label} href={href} aria-current={on ? "page" : undefined} className={cn("flex min-h-10 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors", on ? "bg-raised font-medium text-ink" : "text-muted hover:bg-raised/60 hover:text-ink")}>
              <Icon size={18} className="shrink-0" />{label}{href === "/cards" && due.length > 0 && <span className="ml-auto rounded-full bg-mark px-2 py-0.5 text-xs font-semibold tabular-nums text-[#16212b]" title="To revise today">{due.length}<span className="sr-only"> to revise today</span></span>}
            </Link>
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
      <aside className="hidden w-[248px] shrink-0 border-r border-line bg-panel md:block">{nav}</aside>
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button className="absolute inset-0 bg-black/70" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <aside className="relative h-full w-[280px] max-w-[85vw] border-r border-line bg-panel">{nav}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-1 border-b border-line px-3 sm:px-6">
          <button className="btn btn-quiet btn-icon md:hidden" onClick={() => setDrawer(true)} aria-label="Open menu"><MenuIcon size={20} /></button>
          {!home && <Link href="/library" className="btn btn-quiet btn-icon hidden sm:inline-flex" aria-label="Back to library" title="Back to library"><ChevronLeft size={19} /></Link>}
          <p className="min-w-0 flex-1 truncate pl-1 text-[17px] font-semibold">{title}</p>
          <ThemeToggle />
          <Menu
            label={unread ? "Notifications, new" : "Notifications"}
            onOpen={markRead}
            panelClass="top-11 w-[min(340px,calc(100vw-2rem))]"
            icon={<span className="relative"><Bell size={19} />{unread && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-mark" />}</span>}
          >
            {() => notices.length ? (
              <>
                <ul className="max-h-80 overflow-auto">{notices.map((n) => <li key={n.id} className="px-2.5 py-2 text-sm"><p>{n.text}</p><p className="mt-0.5 text-xs text-muted">{ago(n.at)}</p></li>)}</ul>
                <div className="mt-1 border-t border-line pt-1"><MenuItem onClick={clear}>Clear all</MenuItem></div>
              </>
            ) : <p className="px-2.5 py-3 text-sm text-muted">Finished timers, tasks and uploads show up here.</p>}
          </Menu>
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
