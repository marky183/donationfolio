"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/vault", label: "Vault" },
  { href: "/packet", label: "Packet" },
  { href: "/account", label: "Account" },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-stone-200 bg-white/95 backdrop-blur safe-bottom">
      <div className="mx-auto flex max-w-lg items-stretch justify-around">
        {LINKS.map((l) => {
          const active =
            l.href === "/"
              ? pathname === "/"
              : pathname === l.href || pathname.startsWith(l.href + "/");
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-medium ${
                active ? "text-stone-900" : "text-stone-400"
              }`}
            >
              <span
                className={`h-1.5 w-6 rounded-full ${
                  active ? "bg-stone-900" : "bg-transparent"
                }`}
              />
              {l.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function AppShell({
  children,
  hideNav,
}: {
  children: React.ReactNode;
  hideNav?: boolean;
}) {
  return (
    <div className="min-h-dvh bg-stone-50 text-stone-900">
      <div className={`mx-auto max-w-lg px-4 pt-4 ${hideNav ? "pb-8" : "pb-24"}`}>
        {children}
      </div>
      {!hideNav && <Nav />}
    </div>
  );
}
