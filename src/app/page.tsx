import { ClientOnly } from "@/components/ClientOnly";
import { Console } from "@/components/Console";

function ConsoleSkeleton() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg border border-border bg-surface" />
            <div className="space-y-1.5">
              <div className="shimmer h-3.5 w-44 rounded bg-muted" />
              <div className="shimmer h-3 w-28 rounded bg-muted" />
            </div>
          </div>
          <div className="shimmer h-7 w-24 rounded-full bg-muted" />
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((card) => (
            <div key={card} className="rounded-xl border border-border bg-surface/70 px-4 py-3">
              <div className="shimmer h-3 w-16 rounded bg-muted" />
              <div className="shimmer mt-3 h-6 w-10 rounded bg-muted" />
            </div>
          ))}
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <div className="shimmer h-64 rounded-2xl border border-border bg-surface/70" />
            <div className="shimmer h-40 rounded-2xl border border-border bg-surface/70" />
          </div>
          <div className="shimmer h-80 rounded-2xl border border-border bg-surface/70" />
        </div>
      </main>
    </div>
  );
}

export default function Home() {
  return (
    <ClientOnly fallback={<ConsoleSkeleton />}>
      <Console />
    </ClientOnly>
  );
}