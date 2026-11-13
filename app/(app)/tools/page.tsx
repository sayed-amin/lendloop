"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES, type Category } from "@/convex/lib/constants";
import { todayUtc } from "@/convex/lib/dates";
import { Badge, Empty, ErrorText, TrustedBadge, btn, btnDanger, btnPrimary, card, categoryLabel, errorMessage, formatRange, input } from "@/lib/ui";

export default function ToolsPage() {
  const [category, setCategory] = useState<Category | "all">("all");
  const tools = useQuery(api.tools.list, { category: category === "all" ? undefined : category });
  const viewer = useQuery(api.users.viewer);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Browse tools</h1>
        <select className={`${input} w-auto`} value={category} onChange={(e) => setCategory(e.target.value as Category | "all")} aria-label="Filter by category">
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {categoryLabel(c)}
            </option>
          ))}
        </select>
      </div>

      {tools === undefined ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : tools.length === 0 ? (
        <Empty>No tools in this category yet.</Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {tools.map((tool) => (
            <ToolCard key={tool._id} tool={tool} isAdmin={viewer?.role === "admin"} />
          ))}
        </ul>
      )}
    </div>
  );
}

type Tool = FunctionReturnType<typeof api.tools.list>[number];

function ToolCard({ tool, isAdmin }: { tool: Tool; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const removeTool = useMutation(api.tools.remove);
  const [error, setError] = useState<string | null>(null);

  async function onRemove() {
    if (!confirm(`Remove "${tool.name}" from LendLoop?`)) return;
    try {
      await removeTool({ toolId: tool._id });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <li className={`${card} flex flex-col gap-2`}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-medium">{tool.name}</h2>
        {tool.available ? (
          <Badge tone="green">Available</Badge>
        ) : (
          <Badge tone="blue">On loan{tool.onLoanUntil ? ` until ${formatRange(tool.onLoanUntil, tool.onLoanUntil)}` : ""}</Badge>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge>{categoryLabel(tool.category)}</Badge>
        <Badge>Condition: {tool.condition}</Badge>
      </div>
      <p className="text-sm text-stone-600">{tool.description}</p>
      <p className="flex items-center gap-2 text-xs text-stone-500">
        Lent by {tool.isMine ? "you" : tool.owner.firstName} {tool.owner.trustedLender && <TrustedBadge />}
      </p>
      <div className="mt-auto flex flex-wrap gap-2 pt-2">
        {!tool.isMine && !tool.viewerHasOpenRequest && (
          <button className={btnPrimary} onClick={() => setOpen((o) => !o)}>
            Request to borrow
          </button>
        )}
        {tool.viewerHasOpenRequest && <Badge tone="amber">You have an open request</Badge>}
        {isAdmin && (
          <button className={btnDanger} onClick={onRemove}>
            Remove listing
          </button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {open && <RequestForm toolId={tool._id} onDone={() => setOpen(false)} />}
    </li>
  );
}

function RequestForm({ toolId, onDone }: { toolId: Id<"tools">; onDone: () => void }) {
  const today = todayUtc();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useMutation(api.loans.request);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request({ toolId, startDate, endDate });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2 rounded-md bg-stone-50 p-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-stone-600">
          From
          <input type="date" className={input} min={today} value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </label>
        <label className="text-xs text-stone-600">
          Until
          <input type="date" className={input} min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
        </label>
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={busy}>
          Send request
        </button>
        <button type="button" className={btn} onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
