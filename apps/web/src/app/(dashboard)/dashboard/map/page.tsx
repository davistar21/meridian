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
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">{t.subtitle}</p>
      </div>
      <MapView />
    </div>
  );
}
