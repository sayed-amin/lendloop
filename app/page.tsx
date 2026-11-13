import Link from "next/link";
import { Suspense } from "react";
import { Show, SignInButton } from "@clerk/nextjs";
import { PublicToolList } from "@/components/PublicToolList";
import { btn, btnPrimary } from "@/lib/ui";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <header className="flex items-center justify-between">
        <span className="text-lg font-semibold">LendLoop</span>
        <Suspense fallback={null}>
          <Show when="signed-in">
            <Link href="/tools" className={btn}>
              Open app
            </Link>
          </Show>
        </Suspense>
      </header>

      <section className="mt-16">
        <h1 className="text-4xl font-bold tracking-tight">Borrow what you need. Lend what you don&apos;t.</h1>
        <p className="mt-3 max-w-xl text-stone-600">
          Your neighbours already own the drill, the ladder and the tent. LendLoop helps you share them.
        </p>
        <div className="mt-6 h-9">
          {/* Auth state is request-specific, so it streams in behind a Suspense boundary. */}
          <Suspense fallback={null}>
          <Show
            when="signed-out"
            fallback={
              <Link href="/tools" className={btnPrimary}>
                Browse and borrow
              </Link>
            }
          >
            <SignInButton mode="modal" forceRedirectUrl="/tools">
              <button className={btnPrimary}>Sign in to lend or borrow</button>
            </SignInButton>
          </Show>
          </Suspense>
        </div>
      </section>

      <section className="mt-14">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Available now</h2>
        <PublicToolList />
      </section>
    </main>
  );
}
