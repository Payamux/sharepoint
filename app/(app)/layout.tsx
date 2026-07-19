import { redirect } from "next/navigation";
import { FolderTree } from "@/components/folder-tree";
import { LogoutButton } from "@/components/logout-button";
import { auth } from "@/lib/auth";
import { getAccessibleFolderTree } from "@/lib/permissions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const tree = await getAccessibleFolderTree(session.user.id);

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center justify-between border-b px-6 py-3">
        <span className="text-sm font-semibold tracking-tight">SecureShare</span>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span>{session.user.email}</span>
          <LogoutButton />
        </div>
      </header>
      <div className="flex flex-1">
        <aside className="w-64 shrink-0 border-r">
          <FolderTree nodes={tree} isAdmin={session.user.role === "ADMIN"} />
        </aside>
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
