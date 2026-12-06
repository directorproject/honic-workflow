import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Merged into /projects; old links keep working. */
export default function ClientSideRedirect() {
  redirect("/projects?view=client-side");
}
