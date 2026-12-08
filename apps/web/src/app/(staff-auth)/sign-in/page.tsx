import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DevSignIn } from "@/components/auth/DevSignIn";
import { SignInForm } from "@/components/auth/SignInForm";
import { Logo } from "@/components/shell/Logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isMocked } from "@/lib/api/mode";
import { getCurrentStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";
import { DEMO_USERS } from "@/server/db/seed/synthetic";
import { env } from "@/server/env";
import { playfair } from "../../fonts";

export const metadata: Metadata = { title: { absolute: "Sign in · Meridian" } };

export default async function SignInPage() {
  if (await getCurrentStaff()) redirect("/dashboard");
  const t = getMessages().signIn;

  return (
    <main
      id="main"
      className={`${playfair.variable} flex min-h-dvh items-center justify-center bg-background px-4 py-10`}
    >
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center gap-2.5 self-center">
          <Logo />
          <span className="text-[17px] font-bold">Meridian</span>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="font-serif text-2xl font-semibold">{t.title}</h1>
            </CardTitle>
            <CardDescription>{t.body}</CardDescription>
          </CardHeader>
          <CardContent>
            <SignInForm showMockHint={isMocked("auth.login")} />
          </CardContent>
        </Card>
        {env().AUTH_DEV_LOGIN && <DevSignIn users={DEMO_USERS} />}
      </div>
    </main>
  );
}
