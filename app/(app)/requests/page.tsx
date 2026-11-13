"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ActivityLine, Empty, ErrorText, StatusBadge, TrustedBadge, btn, card, errorMessage, formatRange } from "@/lib/ui";

export default function MyRequestsPage() {
  const loans = useQuery(api.loans.mine);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">My requests</h1>
      {loans === undefined ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : loans.length === 0 ? (
        <Empty>You have not asked to borrow anything yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {loans.map((loan) => (
            <li key={loan._id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <div className="space-y-1">
                <p className="font-medium">{loan.toolName}</p>
                <p className="flex items-center gap-2 text-sm text-stone-600">
                  From {loan.ownerFirstName} {loan.ownerTrusted && <TrustedBadge />} · {formatRange(loan.startDate, loan.endDate)}
                </p>
                <ActivityLine activity={loan.activity} />
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={loan.status} overdue={loan.overdue} />
                {loan.status === "pending" && <CancelButton loanId={loan._id} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CancelButton({ loanId }: { loanId: Id<"loans"> }) {
  const cancel = useMutation(api.loans.cancel);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button className={btn} onClick={() => cancel({ loanId }).catch((e) => setError(errorMessage(e)))}>
        Cancel request
      </button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
