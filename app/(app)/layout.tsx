import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { AppNav } from "@/components/AppNav";
import { EnsureUser } from "@/components/EnsureUser";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 px-4 py-3">
          <Link href="/" className="font-semibold">
            LendLoop
          </Link>
          <AppNav />
          <div className="ml-auto">
            <UserButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <EnsureUser>{children}</EnsureUser>
      </main>
    </div>
  );
}
