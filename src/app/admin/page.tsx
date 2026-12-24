import { redirect } from "next/navigation";
import AdminDashboardClient from "@/app/admin/AdminDashboardClient";
import { verifyServerAdminSession } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await verifyServerAdminSession();
  if (!session.authenticated) {
    redirect("/admin/login");
  }
  return <AdminDashboardClient />;
}
