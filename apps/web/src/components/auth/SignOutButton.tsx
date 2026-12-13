"use client";

import { LogOutIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/endpoints";
import { getMessages } from "@/messages";

const t = getMessages().account;

/** Ends the session server-side, then returns to the sign-in page. */
export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "pending" | "failed">("idle");

  async function signOut() {
    setState("pending");
    try {
      await api.auth.logout();
      router.replace("/sign-in");
      router.refresh();
    } catch {
      setState("failed");
    }
  }

  const label =
    state === "pending" ? t.signingOut : state === "failed" ? t.signOutFailed : t.signOut;

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={signOut}
      disabled={state === "pending"}
      className={className}
    >
      <LogOutIcon aria-hidden />
      <span aria-live="polite">{label}</span>
    </Button>
  );
}
