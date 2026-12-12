import { GoogleSignIn } from "@/components/GoogleSignIn";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6">
      <h1 className="text-2xl font-semibold">Sign in to Cutroom</h1>
      <GoogleSignIn />
      {error ? <p className="text-sm text-red-400">Sign-in failed. Please try again.</p> : null}
    </main>
  );
}
