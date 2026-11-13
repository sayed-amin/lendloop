"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CONDITIONS, DESCRIPTION_MAX, NAME_MAX, type Category, type Condition } from "@/convex/lib/constants";
import { Badge, Empty, ErrorText, btn, btnDanger, btnPrimary, card, categoryLabel, errorMessage, input } from "@/lib/ui";

type Listing = FunctionReturnType<typeof api.tools.mine>[number];
type Draft = { name: string; category: Category; condition: Condition; description: string };
const EMPTY: Draft = { name: "", category: "power_tools", condition: "good", description: "" };

export default function ListingsPage() {
  const listings = useQuery(api.tools.mine);
  const [editing, setEditing] = useState<Listing | null>(null);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold">My listings</h1>
        {listings === undefined ? (
          <p className="text-sm text-stone-500">Loading…</p>
        ) : listings.length === 0 ? (
          <Empty>You are not lending anything yet. Add your first tool.</Empty>
        ) : (
          <ul className="space-y-3">
            {listings.map((tool) => (
              <ListingRow key={tool._id} tool={tool} onEdit={() => setEditing(tool)} />
            ))}
          </ul>
        )}
      </section>
      <aside>
        <ToolForm key={editing?._id ?? "new"} editing={editing} onDone={() => setEditing(null)} />
      </aside>
    </div>
  );
}

function ListingRow({ tool, onEdit }: { tool: Listing; onEdit: () => void }) {
  const remove = useMutation(api.tools.remove);
  const [error, setError] = useState<string | null>(null);

  async function onRemove() {
    if (!confirm(`Remove "${tool.name}"? Pending requests for it will be cancelled.`)) return;
    try {
      await remove({ toolId: tool._id });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <li className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">{tool.name}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge>{categoryLabel(tool.category)}</Badge>
            <Badge>Condition: {tool.condition}</Badge>
            {tool.available ? <Badge tone="green">Available</Badge> : <Badge tone="blue">On loan</Badge>}
            {tool.pendingRequests > 0 && <Badge tone="amber">{tool.pendingRequests} pending</Badge>}
          </div>
        </div>
        <div className="flex gap-2">
          <button className={btn} onClick={onEdit}>
            Edit
          </button>
          <button className={btnDanger} onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

function ToolForm({ editing, onDone }: { editing: Listing | null; onDone: () => void }) {
  const [draft, setDraft] = useState<Draft>(editing ? { ...editing } : EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const fields = { name: draft.name, category: draft.category, condition: draft.condition, description: draft.description };
      if (editing) await update({ toolId: editing._id, ...fields });
      else await create(fields);
      setDraft(EMPTY);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={`${card} space-y-3`}>
      <h2 className="font-semibold">{editing ? "Edit listing" : "Lend a tool"}</h2>
      <label className="block text-xs text-stone-600">
        Name
        <input className={input} value={draft.name} maxLength={NAME_MAX} onChange={(e) => set("name", e.target.value)} required />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-stone-600">
          Category
          <select className={input} value={draft.category} onChange={(e) => set("category", e.target.value as Category)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-stone-600">
          Condition
          <select className={input} value={draft.condition} onChange={(e) => set("condition", e.target.value as Condition)}>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-xs text-stone-600">
        Short description
        <textarea
          className={input}
          rows={3}
          value={draft.description}
          maxLength={DESCRIPTION_MAX}
          onChange={(e) => set("description", e.target.value)}
          required
        />
      </label>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={busy}>
          {editing ? "Save changes" : "Add listing"}
        </button>
        {editing && (
          <button type="button" className={btn} onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
