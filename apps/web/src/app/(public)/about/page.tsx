import { ProseSections } from "@/components/site/ProseSections";
import { getMessages } from "@/messages";

export const metadata = { title: "About · Meridian" };

export default function AboutPage() {
  const t = getMessages().about;
  return <ProseSections title={t.title} lead={t.lead} sections={t.sections} />;
}
