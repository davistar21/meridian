import { ProseSections } from "@/components/site/ProseSections";
import { getMessages } from "@/messages";

export const metadata = { title: "Privacy · Meridian" };

export default function PrivacyPage() {
  const t = getMessages().privacy;
  return <ProseSections title={t.title} lead={t.lead} sections={t.sections} />;
}
