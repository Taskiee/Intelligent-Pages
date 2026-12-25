"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { usePathname } from "next/navigation";
import { keepPage, startOffline } from "@/lib/offline";

/** Starts offline support, keeps the page you're on, and says when the connection is gone. */
export default function Offline() {
  const [off, setOff] = useState(false);
  const path = usePathname();
  useEffect(() => {
    void startOffline();
    const check = () => setOff(!navigator.onLine);
    check();
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => {
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
    };
  }, []);
  useEffect(() => {
    // After the page has fetched what it needs, so all of it is kept.
    const ids = [1_000, 8_000, 45_000].map((ms) => setTimeout(() => void keepPage(path).catch(() => {}), ms));
    return () => ids.forEach(clearTimeout);
  }, [path]);
  if (!off) return null;
  return <p role="status" className="fixed left-1/2 top-2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-raised px-4 py-1.5 text-sm shadow-lg"><WifiOff size={15} />You&apos;re offline. Books you&apos;ve opened here still work.</p>;
}
