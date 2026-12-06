import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Merged into /finance; old links keep working. */
export default function PeerHelpRedirect() {
  redirect("/finance?tab=peer-help");
}
