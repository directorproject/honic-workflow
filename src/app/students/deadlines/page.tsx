import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Merged into /students; old links keep working. */
export default function DeadlinesRedirect() {
  redirect("/students?tab=deadlines");
}
