import Link from "next/link";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth";

export default async function DashboardPage() {
  const session = await auth();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-2 p-8">
      <h1 className="text-xl font-semibold tracking-tight">
        Bienvenue, {session?.user.name}
      </h1>
      <p className="text-sm text-muted-foreground">
        L&apos;arborescence des dossiers partagés apparaîtra ici.
      </p>
      {session?.user.role === "ADMIN" ? (
        <Button render={<Link href="/admin" />} className="mt-4 w-fit">
          Administration
        </Button>
      ) : null}
    </div>
  );
}
