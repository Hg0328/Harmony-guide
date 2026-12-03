import { HarmonyApp } from "@/components/HarmonyApp";
import { songLibrary } from "@/data/songs";

export default function Home() {
  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-2">
        <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">Harmony Guide</h1>
        <p className="max-w-prose text-muted">
          Pick a song or upload a recording, say how many of you are singing, and get a part for each singer to
          follow and practise.
        </p>
      </header>
      <HarmonyApp songs={songLibrary} />
    </main>
  );
}
