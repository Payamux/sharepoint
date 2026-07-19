"use client";

import { useState, type FormEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MarkdownPreview } from "@/components/markdown-preview";

interface NoteEditorProps {
  initialTitle?: string;
  initialContent?: string;
  submitLabel: string;
  onSubmit: (values: { title: string; contentMd: string }) => Promise<{ error?: string } | void>;
}

export function NoteEditor({
  initialTitle = "",
  initialContent = "",
  submitLabel,
  onSubmit,
}: NoteEditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [contentMd, setContentMd] = useState(initialContent);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await onSubmit({ title, contentMd });
      if (result?.error) setError(result.error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="note-title">Titre</Label>
        <Input
          id="note-title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      <Tabs defaultValue="edit">
        <TabsList>
          <TabsTrigger value="edit">Édition</TabsTrigger>
          <TabsTrigger value="preview">Aperçu</TabsTrigger>
        </TabsList>
        <TabsContent value="edit">
          <Textarea
            required
            rows={16}
            placeholder="Écrivez en markdown…"
            value={contentMd}
            onChange={(e) => setContentMd(e.target.value)}
            className="font-mono"
          />
        </TabsContent>
        <TabsContent value="preview">
          <div className="min-h-[24rem] rounded-md border p-4">
            {contentMd.trim() ? (
              <MarkdownPreview content={contentMd} />
            ) : (
              <p className="text-sm text-muted-foreground">Rien à prévisualiser.</p>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <Button type="submit" disabled={loading} className="w-fit">
        {loading ? "Enregistrement…" : submitLabel}
      </Button>
    </form>
  );
}
