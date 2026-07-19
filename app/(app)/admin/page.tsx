import Link from "next/link";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { prisma } from "@/lib/db";

export default async function AdminOverviewPage() {
  const [pendingCount, activeCount, suspendedCount, folderCount, auditCount] = await Promise.all([
    prisma.user.count({ where: { status: "PENDING" } }),
    prisma.user.count({ where: { status: "ACTIVE" } }),
    prisma.user.count({ where: { status: "SUSPENDED" } }),
    prisma.folder.count(),
    prisma.auditLog.count(),
  ]);

  const stats = [
    { label: "Comptes en attente", value: pendingCount, href: "/admin/accounts" },
    { label: "Comptes actifs", value: activeCount, href: "/admin/accounts" },
    { label: "Comptes suspendus", value: suspendedCount, href: "/admin/accounts" },
    { label: "Dossiers", value: folderCount, href: "/admin/permissions" },
    { label: "Entrées du journal d'audit", value: auditCount, href: "/admin/audit-log" },
  ];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Administration</h1>
        <p className="text-sm text-muted-foreground">Vue d&apos;ensemble du système.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href}>
            <Card className="transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardDescription>{stat.label}</CardDescription>
                <CardTitle className="text-2xl">{stat.value}</CardTitle>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
