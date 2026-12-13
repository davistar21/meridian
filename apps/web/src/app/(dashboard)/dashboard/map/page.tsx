import { MapView } from "@/components/map/MapView";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";
import { redirect } from "next/navigation";

export const metadata = { title: "Map" };

export default async function MapPage() {
  const user = await requireStaff();
  if (user.role === "accreditation_officer") redirect("/dashboard/observers");
  const t = getMessages().map;
  return (
    <PageBody>
      <PageHeader title={t.title} description={t.subtitle} />
      <MapView />
    </PageBody>
  );
}
