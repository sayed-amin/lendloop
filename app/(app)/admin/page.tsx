"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Badge, Empty, StatusBadge, btn, card, formatRange, timeAgo } from "@/lib/ui";

export default function AdminPage() {
  const health = useQuery(api.admin.automationHealth);
  const loans = useQuery(api.admin.loans);
  const users = useQuery(api.admin.users);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const retry = useMutation(api.admin.retryDelivery);

  if (health === null || loans === null || users === null) return <Empty>Admins only.</Empty>;
  if (health === undefined || loans === undefined || users === undefined) {
    return <p className="text-sm text-stone-500">Loading…</p>;
  }

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Admin</h1>
        <h2 className="font-semibold">Automation health</h2>
        <div className={`${card} space-y-3 text-sm`}>
          <p>
            Deliveries waiting or retrying: <strong>{health.pendingDeliveries}</strong> · Failed after all retries:{" "}
            <strong>{health.failedDeliveries.length}</strong> · Failed n8n runs: <strong>{health.n8nFailures.length}</strong>
          </p>
          {health.failedDeliveries.map((f) => (
            <div key={f._id} className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2">
              <span>
                <Badge tone="red">{f.event}</Badge> {f.attempts} attempts · {f.lastError}
              </span>
              <button className={btn} onClick={() => retry({ outboxId: f._id })}>
                Retry
              </button>
            </div>
          ))}
          {health.n8nFailures.map((f) => (
            <p key={f._id} className="border-t border-stone-100 pt-2">
              <Badge tone="red">n8n</Badge> {f.workflow}
              {f.node ? ` › ${f.node}` : ""}: {f.message} <span className="text-stone-500">({timeAgo(f.at)})</span>
            </p>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">All loans</h2>
        {loans.length === 0 ? (
          <Empty>No loans yet.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-stone-500">
                <tr>
                  <th className="px-3 py-2">Tool</th>
                  <th className="px-3 py-2">Lender</th>
                  <th className="px-3 py-2">Borrower</th>
                  <th className="px-3 py-2">Dates</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {loans.map((loan) => (
                  <tr key={loan._id} className="border-t border-stone-100">
                    <td className="px-3 py-2">
                      {loan.toolName} {loan.toolRemoved && <Badge>removed</Badge>}
                    </td>
                    <td className="px-3 py-2">{loan.ownerName}</td>
                    <td className="px-3 py-2">{loan.borrowerName}</td>
                    <td className="px-3 py-2">{formatRange(loan.startDate, loan.endDate)}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={loan.status} overdue={loan.overdue} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Lenders</h2>
        <p className="text-sm text-stone-500">To remove a listing, use “Remove listing” on Browse tools.</p>
        <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
          {users.map((user) => (
            <li key={user._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span>
                {user.name} <span className="text-stone-500">{user.email}</span> {user.role === "admin" && <Badge>admin</Badge>}
              </span>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={user.trustedLender}
                  onChange={(e) => setTrusted({ userId: user._id, trusted: e.target.checked })}
                />
                Trusted Lender
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
