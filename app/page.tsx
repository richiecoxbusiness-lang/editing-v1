import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-medium text-sky-400">AI editing agents</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">Raw footage in. Post-ready edit out.</h1>
      <p className="mt-4 text-lg text-neutral-400">
        Drop a talking-head video. An agent cuts the dead air and bad takes, picks the hook, adds captions and
        zooms, and hands back a 9:16 video.
      </p>
      <div className="mt-8 flex items-center gap-4">
        <Link href="/dashboard" className="rounded-lg bg-sky-500 px-5 py-2.5 font-semibold text-white hover:bg-sky-400">
          Get started
        </Link>
        <Link href="/setup" className="text-sm text-neutral-400 hover:text-neutral-100">
          Check setup
        </Link>
      </div>
    </main>
  );
}
