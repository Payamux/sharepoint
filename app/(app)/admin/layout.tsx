import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin-nav";
import { auth } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    redirect("/");
  }

  return (
    <div className="flex flex-col">
      <AdminNav />
      {children}
    </div>
  );
}
