import type { NextConfig } from "next";

// CSP (avec nonce par requête) est posée dans middleware.ts — elle doit
// varier à chaque requête, ce que next.config.ts ne permet pas. Les autres
// headers ci-dessous sont statiques et s'appliquent à toutes les réponses,
// y compris les assets statiques.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
