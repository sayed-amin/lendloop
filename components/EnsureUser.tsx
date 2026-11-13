"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { ErrorText, errorMessage } from "@/lib/ui";

/** Creates the Convex user record on first sign-in and waits for it before rendering the app. */
export function EnsureUser({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const store = useMutation(api.users.store);
  const viewer = useQuery(api.users.viewer);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated) store().catch((e) => setError(errorMessage(e)));
  }, [isAuthenticated, store]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!isLoading && !isAuthenticated) {
    return (
      <ErrorText>
        Your session could not be verified by the backend. Check the Clerk &quot;convex&quot; JWT template and
        CLERK_JWT_ISSUER_DOMAIN (see README).
      </ErrorText>
    );
  }
  if (isLoading || !viewer) return <p className="text-sm text-stone-500">Loading…</p>;
  return <>{children}</>;
}
