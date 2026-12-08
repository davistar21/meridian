import { UsersAdmin } from "@/components/admin/UsersAdmin";
import { Banner } from "@/components/meridian";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Staff accounts" };

export default async function UsersPage() {
  const user = await requireStaff();
  const t = getMessages().users;
  return (
    <div className="flex flex-col gap-5 px-4 py-6 sm:px-7">
      <div>
        <h1 className="font-serif text-3xl font-semibold">{t.title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">{t.subtitle}</p>
      </div>
      {user.role === "admin" ? (
        <UsersAdmin selfId={user.id} />
      ) : (
        <Banner tone="info">{t.notAdmin}</Banner>
      )}
    </div>
  );
}
