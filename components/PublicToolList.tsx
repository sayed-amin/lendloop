"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Badge, Empty, categoryLabel } from "@/lib/ui";

export function PublicToolList() {
  const tools = useQuery(api.tools.listPublic);
  if (tools === undefined) return <p className="text-sm text-stone-500">Loading tools…</p>;
  if (tools.length === 0) return <Empty>No tools are available right now. Be the first to lend one.</Empty>;
  return (
    <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
      {tools.map((tool, i) => (
        <li key={`${tool.name}-${i}`} className="flex items-center justify-between px-4 py-3">
          <span className="font-medium">{tool.name}</span>
          <Badge>{categoryLabel(tool.category)}</Badge>
        </li>
      ))}
    </ul>
  );
}
