import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Merged into /titles#claims; old links keep working. */
export default function RequestedTitlesRedirect() {
  redirect("/titles#claims");
}
