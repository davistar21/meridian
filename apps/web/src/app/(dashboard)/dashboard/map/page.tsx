import { MapView } from "@/components/map/MapView";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";
import { redirect } from "next/navigation";

export const metadata = { title: "Map" };

export default async function MapPage() {
  const user = await requireStaff();
  if (user.role === "accreditation_officer") redirect("/dashboard/observers");
  const t = getMessages().map;
  return (
    <div className="flex flex-col gap-5 px-4 py-6 sm:px-7">
      <div>
        <h1 className="font-serif text-3xl font-semibold">{t.title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">{t.subtitle}</p>
      </div>
      <MapView />
    </div>
  );
}
