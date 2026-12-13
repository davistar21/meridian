import { IncidentDetailView } from "@/components/incidents/IncidentDetailView";
import { requireStaff } from "@/lib/auth/current-staff";

export const metadata = { title: "Incident" };

/** Roles that may record a review; the API checks this again. */
const REVIEWERS = new Set(["vetted_analyst", "legal"]);

export default async function IncidentPage({ params }: PageProps<"/dashboard/incidents/[id]">) {
  const user = await requireStaff();
  const { id } = await params;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 lg:py-10">
      <IncidentDetailView
        id={id}
        canReview={REVIEWERS.has(user.role)}
        canBuildPack={user.role === "legal"}
      />
    </div>
  );
}
