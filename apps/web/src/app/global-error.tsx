"use client";

/**
 * The last resort: the root layout itself failed, so there are no global styles, fonts, tokens or branding here. Plain
 * inline styles in the brand's cream and purple, and no app name (it comes from Platform admin › Branding).
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#fef7f0", color: "#1e1b4b", fontFamily: "system-ui, sans-serif" }}>
        <title>This didn&apos;t load</title>
        <main role="alert" style={{ padding: 24, textAlign: "center" }}>
          <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 500, fontSize: 34, margin: 0 }}>This didn&apos;t load</h1>
          <p style={{ margin: "8px 0 24px" }}>It&apos;s a problem on our side, and it&apos;s usually brief.</p>
          <button type="button" onClick={() => retry()} style={{ minHeight: 44, padding: "0 22px", border: 0, borderRadius: 999, background: "#6d5bf5", color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
