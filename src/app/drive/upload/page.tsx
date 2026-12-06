import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Merged into /drive; old links keep working. */
export default function DriveUploadRedirect() {
  redirect("/drive?tab=upload");
}
