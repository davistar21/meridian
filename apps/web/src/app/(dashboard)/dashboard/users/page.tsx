import { UsersAdmin } from "@/components/admin/UsersAdmin";
import { Banner } from "@/components/meridian";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Staff accounts" };

export default async function UsersPage() {
  const user = await requireStaff();
  const t = getMessages().users;
  return (
    <PageBody>
      <PageHeader title={t.title} description={t.subtitle} />
      {user.role === "admin" ? (
        <UsersAdmin selfId={user.id} />
      ) : (
        <Banner tone="info">{t.notAdmin}</Banner>
      )}
    </PageBody>
  );
}
