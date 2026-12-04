import { redirect } from "next/navigation";

/** Staff land in the situation room; observers open the installed app at /capture. */
export default function Root() {
  redirect("/dashboard");
}
