import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-24">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <h1 className="text-lg font-semibold tracking-tight">Page introuvable</h1>
        <p className="text-sm text-muted-foreground">
          Cette page n&apos;existe pas, ou vous n&apos;y avez pas accès.
        </p>
        <Button render={<Link href="/" />} className="mt-2">
          Retour à l&apos;accueil
        </Button>
      </div>
    </div>
  );
}
