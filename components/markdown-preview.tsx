import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Rendu markdown en lecture seule. react-markdown ne rend jamais de HTML
 * brut par défaut (pas de plugin rehype-raw) : le contenu utilisateur ne
 * peut donc pas injecter de balises arbitraires — pas de WYSIWYG lourd,
 * pas de risque XSS via le markdown lui-même.
 */
export function MarkdownPreview({ content }: { content: string }) {
  return (
    <div className="prose prose-sm dark:prose-invert max-w-none prose-a:text-primary">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}
