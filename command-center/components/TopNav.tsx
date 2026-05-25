"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS: [string, string][] = [
  ["/", "Dashboard"],
  ["/tree", "Tree"],
  ["/organisms", "Organisms"],
  ["/stats", "Stats"],
  ["/system", "System"],
  ["/logs", "Logs"],
  ["/settings", "Settings"],
];

export default function TopNav() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-wrap gap-1">
      {LINKS.map(([href, label]) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={
              "rounded px-3 py-1.5 text-sm transition-colors " +
              (active
                ? "bg-neutral-800 text-neutral-100"
                : "text-neutral-400 hover:bg-neutral-800/50 hover:text-neutral-200")
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
