"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ActivityLine, Empty, ErrorText, StatusBadge, btn, btnPrimary, card, errorMessage, formatRange } from "@/lib/ui";

export default function IncomingRequestsPage() {
  const loans = useQuery(api.loans.incoming);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Incoming requests</h1>
      {loans === undefined ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : loans.length === 0 ? (
        <Empty>No one has asked to borrow your tools yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {loans.map((loan) => (
            <li key={loan._id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <div className="space-y-1">
                <p className="font-medium">{loan.toolName}</p>
                <p className="text-sm text-stone-600">
                  {loan.borrowerFirstName} · {formatRange(loan.startDate, loan.endDate)}
                </p>
                <ActivityLine activity={loan.activity} />
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={loan.status} overdue={loan.overdue} />
                <LoanActions loanId={loan._id} status={loan.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LoanActions({ loanId, status }: { loanId: Id<"loans">; status: string }) {
  const decide = useMutation(api.loans.decide);
  const markReturned = useMutation(api.loans.markReturned);
  const [error, setError] = useState<string | null>(null);
  const run = (action: Promise<unknown>) => action.catch((e) => setError(errorMessage(e)));

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        {status === "pending" && (
          <>
            <button className={btnPrimary} onClick={() => run(decide({ loanId, decision: "approve" }))}>
              Approve
            </button>
            <button className={btn} onClick={() => run(decide({ loanId, decision: "decline" }))}>
              Decline
            </button>
          </>
        )}
        {status === "approved" && (
          <button className={btn} onClick={() => run(markReturned({ loanId }))}>
            Mark returned
          </button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
