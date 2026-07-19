import { redirect } from "next/navigation";
import { DeleteAccountDialog } from "@/components/delete-account-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  approveAccountAction,
  changeRoleAction,
  reactivateAccountAction,
  suspendAccountAction,
} from "@/lib/actions/admin-actions";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

export default async function AdminAccountsPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    redirect("/");
  }
  const currentUserId = session.user.id;

  const [pending, active, suspended] = await Promise.all([
    prisma.user.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" } }),
    prisma.user.findMany({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } }),
    prisma.user.findMany({ where: { status: "SUSPENDED" }, orderBy: { createdAt: "asc" } }),
  ]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 p-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Comptes</h1>
        <p className="text-sm text-muted-foreground">
          Approbation, suspension, rôle et suppression des comptes.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>En attente d&apos;approbation ({pending.length})</CardTitle>
          <CardDescription>Aucun accès tant que le compte n&apos;est pas approuvé.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun compte en attente.</p>
          ) : (
            pending.map((user) => (
              <div
                key={user.id}
                className="flex items-center justify-between rounded-md border p-3"
              >
                <div>
                  <p className="text-sm font-medium">{user.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {user.email} {user.emailVerified ? "· email vérifié" : "· email non vérifié"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <form
                    action={async () => {
                      "use server";
                      await approveAccountAction({ userId: user.id });
                    }}
                  >
                    <Button type="submit" size="sm">
                      Approuver
                    </Button>
                  </form>
                  <DeleteAccountDialog
                    userId={user.id}
                    userEmail={user.email}
                    trigger={
                      <Button type="button" size="sm" variant="outline">
                        Rejeter
                      </Button>
                    }
                  />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Comptes actifs ({active.length})</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {active.map((user) => (
            <div key={user.id} className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">
                  {user.name}
                  {user.role === "ADMIN" ? " · admin" : ""}
                </p>
                <p className="text-xs text-muted-foreground">{user.email}</p>
              </div>
              {user.id !== currentUserId ? (
                <div className="flex items-center gap-2">
                  <form
                    action={async () => {
                      "use server";
                      await changeRoleAction({
                        userId: user.id,
                        role: user.role === "ADMIN" ? "MEMBER" : "ADMIN",
                      });
                    }}
                  >
                    <Button type="submit" size="sm" variant="outline">
                      {user.role === "ADMIN" ? "Rétrograder" : "Promouvoir admin"}
                    </Button>
                  </form>
                  <form
                    action={async () => {
                      "use server";
                      await suspendAccountAction({ userId: user.id });
                    }}
                  >
                    <Button type="submit" size="sm" variant="destructive">
                      Suspendre
                    </Button>
                  </form>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">Vous</span>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {suspended.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Comptes suspendus ({suspended.length})</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {suspended.map((user) => (
              <div key={user.id} className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">{user.name}</p>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <form
                    action={async () => {
                      "use server";
                      await reactivateAccountAction({ userId: user.id });
                    }}
                  >
                    <Button type="submit" size="sm" variant="outline">
                      Réactiver
                    </Button>
                  </form>
                  <DeleteAccountDialog
                    userId={user.id}
                    userEmail={user.email}
                    trigger={
                      <Button type="button" size="sm" variant="destructive">
                        Supprimer
                      </Button>
                    }
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
