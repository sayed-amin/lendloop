"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

const LINKS = [
  { href: "/tools", label: "Browse tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming requests" },
];

export function AppNav() {
  const pathname = usePathname();
  const viewer = useQuery(api.users.viewer);
  const links = viewer?.role === "admin" ? [...LINKS, { href: "/admin", label: "Admin" }] : LINKS;
  return (
    <nav className="flex flex-wrap gap-1 text-sm">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={`rounded-md px-2.5 py-1.5 ${
            pathname.startsWith(link.href) ? "bg-stone-100 font-medium" : "text-stone-600 hover:bg-stone-50"
          }`}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
