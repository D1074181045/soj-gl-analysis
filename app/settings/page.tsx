import { redirect } from "next/navigation";
import AccountSettings from "@/components/AccountSettings";
import { getCurrentUser } from "@/lib/auth";
import { getAccountInfo } from "@/lib/data";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const info = await getAccountInfo(user.id);
  if (!info) redirect("/login");
  return <AccountSettings info={info} canDelete={user.role === "user"} />;
}
