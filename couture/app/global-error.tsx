"use client";
export default function Down({ reset }: { error: Error; reset: () => void }) {
  return <html lang="en-IN"><body style={{ margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", textAlign: "center", padding: 24, background: "#35121F", color: "#F3EBDD", fontFamily: "Didot, 'Bodoni 72', Georgia, serif" }}><title>Vastraa Villa</title><h1 style={{ fontWeight: 400, fontSize: "clamp(2.2rem,6vw,4.4rem)", margin: 0 }}>Vastraa Villa</h1><p style={{ fontSize: 19, maxWidth: "38ch" }}>The boutique can’t be reached right now. Please try again in a moment.</p><button onClick={reset} style={{ font: "inherit", fontSize: 18, padding: "14px 30px", background: "#F3EBDD", color: "#35121F", border: 0, cursor: "pointer", justifySelf: "center" }}>Try again</button></body></html>;
}
