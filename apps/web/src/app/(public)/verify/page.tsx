import { PackVerifier } from "@/components/site/PackVerifier";
import { getMessages } from "@/messages";

export const metadata = { title: "Verify a pack · Meridian" };

export default function VerifyPage() {
  const t = getMessages().verify;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-serif text-4xl font-semibold">{t.title}</h1>
        <p className="mt-2 max-w-2xl text-ink-2">{t.subtitle}</p>
      </header>
      <PackVerifier />
    </div>
  );
}
