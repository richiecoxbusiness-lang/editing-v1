import Link from "next/link";
import { AUTH_MODE } from "@/lib/actor";
import { SignOutButton } from "./GoogleSignIn";

export function AppHeader({ email }: { email?: string | null }) {
  return (
    <header className="border-b border-neutral-900">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
        <Link href="/dashboard" className="font-semibold tracking-tight">
          Cutroom
        </Link>
        <div className="flex items-center gap-4">
          {email ? <span className="hidden text-sm text-neutral-500 sm:inline">{email}</span> : null}
          <Link href="/setup" className="text-sm text-neutral-400 hover:text-neutral-100">
            Setup
          </Link>
          {AUTH_MODE === "google" ? <SignOutButton /> : null}
        </div>
      </div>
    </header>
  );
}
