"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { completeLoginAction } from "@/lib/actions/auth-actions";

type Step =
  | { name: "password" }
  | { name: "setup-qr"; ticket: string; qrDataUrl: string; manualKey: string }
  | { name: "setup-codes"; ticket: string; recoveryCodes: string[] }
  | { name: "verify"; ticket: string };

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: "password" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/auth/precheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Une erreur est survenue.");
        return;
      }

      if (data.totpSetupRequired) {
        const setupResponse = await fetch("/api/auth/2fa/setup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ticket: data.ticket }),
        });
        const setupData = await setupResponse.json();
        if (!setupResponse.ok) {
          setError(setupData.error ?? "Une erreur est survenue.");
          return;
        }
        setStep({
          name: "setup-qr",
          ticket: setupData.ticket,
          qrDataUrl: setupData.qrDataUrl,
          manualKey: setupData.manualKey,
        });
      } else {
        setStep({ name: "verify", ticket: data.ticket });
      }
    } catch {
      setError("Une erreur est survenue. Réessayez.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSetupConfirm(event: FormEvent) {
    event.preventDefault();
    if (step.name !== "setup-qr") return;
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/auth/2fa/confirm-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket: step.ticket, code }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Une erreur est survenue.");
        return;
      }
      setStep({
        name: "setup-codes",
        ticket: data.verifyTicket,
        recoveryCodes: data.recoveryCodes,
      });
    } catch {
      setError("Une erreur est survenue. Réessayez.");
    } finally {
      setLoading(false);
    }
  }

  async function finishLogin(ticket: string, values: { code?: string; recoveryCode?: string }) {
    setError(null);
    setLoading(true);
    try {
      const result = await completeLoginAction({ ticket, ...values });
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Une erreur est survenue. Réessayez.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSetupCodesContinue() {
    if (step.name !== "setup-codes") return;
    await finishLogin(step.ticket, { code });
  }

  async function handleVerifySubmit(event: FormEvent) {
    event.preventDefault();
    if (step.name !== "verify") return;
    await finishLogin(
      step.ticket,
      useRecoveryCode ? { recoveryCode } : { code },
    );
  }

  if (step.name === "setup-qr") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Configurer l&apos;authentification à deux facteurs</CardTitle>
          <CardDescription>
            Scannez ce QR code avec votre application d&apos;authentification (Google
            Authenticator, 1Password, Aegis…), puis entrez le code généré.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSetupConfirm}>
          <CardContent className="flex flex-col items-center gap-4">
            {error ? (
              <Alert variant="destructive" className="w-full">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Image
              src={step.qrDataUrl}
              alt="QR code de configuration TOTP"
              width={200}
              height={200}
              className="rounded-md border"
              unoptimized
            />
            <p className="text-center text-xs text-muted-foreground">
              Impossible de scanner ? Entrez cette clé manuellement :
              <br />
              <code className="font-mono">{step.manualKey}</code>
            </p>
            <div className="flex w-full flex-col gap-2">
              <Label htmlFor="setup-code">Code à 6 chiffres</Label>
              <Input
                id="setup-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Vérification…" : "Activer la 2FA"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    );
  }

  if (step.name === "setup-codes") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Codes de récupération</CardTitle>
          <CardDescription>
            Conservez ces codes dans un endroit sûr. Chacun ne peut être utilisé qu&apos;une seule
            fois pour vous connecter si vous perdez l&apos;accès à votre application
            d&apos;authentification.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/30 p-4 font-mono text-sm">
            {step.recoveryCodes.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
        </CardContent>
        <CardFooter>
          <Button onClick={handleSetupCodesContinue} disabled={loading} className="w-full">
            {loading ? "Connexion…" : "J'ai sauvegardé mes codes, continuer"}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (step.name === "verify") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Vérification en deux étapes</CardTitle>
          <CardDescription>
            {useRecoveryCode
              ? "Entrez l'un de vos codes de récupération."
              : "Entrez le code généré par votre application d'authentification."}
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleVerifySubmit}>
          <CardContent className="flex flex-col gap-4">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            {useRecoveryCode ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="recovery-code">Code de récupération</Label>
                <Input
                  id="recovery-code"
                  required
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <Label htmlFor="verify-code">Code à 6 chiffres</Label>
                <Input
                  id="verify-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
            )}
          </CardContent>
          <CardFooter className="flex flex-col items-stretch gap-3">
            <Button type="submit" disabled={loading}>
              {loading ? "Connexion…" : "Se connecter"}
            </Button>
            <button
              type="button"
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              onClick={() => setUseRecoveryCode((v) => !v)}
            >
              {useRecoveryCode ? "Utiliser un code à 6 chiffres" : "Utiliser un code de récupération"}
            </button>
          </CardFooter>
        </form>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connexion</CardTitle>
        <CardDescription>Accédez à vos dossiers partagés.</CardDescription>
      </CardHeader>
      <form onSubmit={handlePasswordSubmit}>
        <CardContent className="flex flex-col gap-4">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Mot de passe</Label>
              <Link
                href="/forgot-password"
                className="text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                Mot de passe oublié ?
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        </CardContent>
        <CardFooter className="flex flex-col items-stretch gap-3">
          <Button type="submit" disabled={loading}>
            {loading ? "Connexion…" : "Continuer"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Pas de compte ?{" "}
            <Link href="/register" className="text-primary underline-offset-4 hover:underline">
              Créer un compte
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}
