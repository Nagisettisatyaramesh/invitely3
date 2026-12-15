"use client";
import { useState } from "react";
import { call } from "@/lib/client";
import { useShop } from "@/lib/shop";
import type { Customer } from "@/lib/types";

/** Mobile number + one-time code. A new number is asked for a name, which creates the account. */
export function SignIn({ onDone }: { onDone?: () => void }) {
  const { setUser, say } = useShop();
  const [step, setStep] = useState<"phone" | "code" | "name">("phone"), [phone, setPhone] = useState(""), [code, setCode] = useState(""), [dev, setDev] = useState<string>(), [bad, setBad] = useState(""), [busy, setBusy] = useState(false);
  const run = (fn: () => Promise<void>) => async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setBad("");
    try { await fn(); } catch (x) { setBad((x as Error).message); }
    setBusy(false);
  };
  const send = run(async () => {
    const d = await call<{ dev_code?: string }>("POST", "/auth/otp", { phone });
    setDev(d.dev_code);
    setCode("");
    setStep("code");
  });
  const verify = (extra: object = {}) => run(async () => {
    const d = await call<{ need_profile?: boolean; customer?: Customer; created?: boolean }>("POST", "/auth/verify", { phone, code, ...extra });
    if (d.need_profile) return setStep("name");
    setUser(d.customer!);
    say(d.created ? `Welcome to Vastraa Villa, ${d.customer!.name.split(" ")[0]}.` : `Welcome back, ${d.customer!.name.split(" ")[0]}.`);
    onDone?.();
  });
  return (
    <div className="max-w-md">
      {step === "phone" && (
        <form className="grid gap-4" onSubmit={send}>
          <label className="field"><span>Mobile number</span><input className="inp num" type="tel" inputMode="tel" autoComplete="tel-national" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10 digits" /></label>
          <button className="btn" disabled={busy}>{busy ? "Sending…" : "Send me a code"}</button>
          <p className="small text-soft">New here? The same step creates your account.</p>
        </form>
      )}
      {step === "code" && (
        <form className="grid gap-4" onSubmit={verify()}>
          <label className="field"><span>Enter the 6-digit code sent to {phone}</span><input autoFocus className="inp num text-xl tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} /></label>
          {dev && <p className="small bg-[#e7dccb] px-4 py-3">Development build, no SMS is sent. Your code is <b className="num">{dev}</b>.</p>}
          <button className="btn" disabled={busy}>{busy ? "Checking…" : "Continue"}</button>
          <div className="flex gap-6"><button type="button" className="lnk" onClick={() => send()} disabled={busy}>Send a new code</button><button type="button" className="lnk" onClick={() => setStep("phone")}>Change number</button></div>
        </form>
      )}
      {step === "name" && (
        <form className="grid gap-4" onSubmit={(e) => { const f = new FormData(e.currentTarget as HTMLFormElement); verify({ name: f.get("name"), email: f.get("email") || null })(e); }}>
          <p className="lead">One last thing: what should we call you?</p>
          <label className="field"><span>Full name</span><input autoFocus name="name" className="inp" autoComplete="name" required maxLength={100} /></label>
          <label className="field"><span>Email (optional)</span><input name="email" type="email" className="inp" autoComplete="email" /></label>
          <button className="btn" disabled={busy}>Create my account</button>
        </form>
      )}
      {bad && <p className="err mt-3" role="alert">{bad}</p>}
    </div>
  );
}
