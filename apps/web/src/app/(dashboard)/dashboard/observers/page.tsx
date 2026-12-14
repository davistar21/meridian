import { ObserversWorkspace } from "@/components/accreditation/ObserversWorkspace";
import { Banner } from "@/components/meridian";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Observers" };

export default async function ObserversPage() {
  const user = await requireStaff();
  const t = getMessages().accreditation;
  return (
    <PageBody>
      <PageHeader title={t.title} description={t.subtitle} />
      {/* The API checks the role again; this only avoids a form that can't work. */}
      {user.role === "accreditation_officer" ? (
        <ObserversWorkspace />
      ) : (
        <Banner tone="info">{t.notOfficer}</Banner>
      )}
    </PageBody>
  );
}
