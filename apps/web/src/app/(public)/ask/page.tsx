import { connection } from "next/server";
import { VoterLanguage } from "@meridian/core";
import { VoterAssistant } from "@/components/site/VoterAssistant";
import { getMessages } from "@/messages";
import { voterAiEnabled } from "@/server/voter/ai";

export const metadata = { title: "Ask or check · Meridian" };

export default async function AskPage() {
  // Read settings per request: the build has none.
  await connection();
  const t = getMessages().voter;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-serif text-4xl font-semibold">{t.title}</h1>
        <p className="mt-2 max-w-2xl text-ink-2">{t.subtitle}</p>
      </header>
      {/* Without a model there are no translations, so only English is offered. */}
      <VoterAssistant languages={voterAiEnabled() ? VoterLanguage.options : ["en"]} />
    </div>
  );
}
