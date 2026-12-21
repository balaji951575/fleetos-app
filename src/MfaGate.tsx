import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ShieldCheck, Smartphone, KeyRound, LogOut, RefreshCw } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

type Factor = { id: string; friendly_name?: string; status?: string; factor_type?: string };
type Props = { session: Session; onVerified: () => void; onSignOut: () => void; children?: ReactNode };

export default function MfaGate({ session, onVerified, onSignOut }: Props) {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"enroll" | "verify">("enroll");
  const [factors, setFactors] = useState<Factor[]>([]);
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      if (!supabase) { if (active) { setError("Supabase is not configured."); setLoading(false); } return; }
      try {
        const [{ data: aal, error: aalError }, { data: listed, error: listError }] = await Promise.all([
          supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
          supabase.auth.mfa.listFactors()
        ]);
        if (aalError) throw aalError;
        if (listError) throw listError;
        if (!active) return;
        if (aal.currentLevel === "aal2") { onVerified(); return; }
        const verified = (listed.totp || []).filter((factor: Factor) => factor.status === "verified");
        if (verified.length) {
          setFactors(verified);
          setFactorId(verified[0].id);
          setMode("verify");
        } else {
          const pending = (listed.all || []).find((factor: Factor) => factor.factor_type === "totp" && factor.status === "unverified");
          if (pending) {
            setFactorId(pending.id);
            setNotice("Finish setting up the authenticator you already started. If you no longer have its QR code, contact support to securely reset the pending setup.");
          } else {
            const { data, error: enrollError } = await supabase.auth.mfa.enroll({
              factorType: "totp",
              friendlyName: "FleetOS authenticator"
            });
            if (enrollError) throw enrollError;
            if (!active) return;
            setFactorId(data.id);
            setQrCode(data.totp.qr_code);
            setSecret(data.totp.secret);
          }
          setMode("enroll");
        }
      } catch (err: any) {
        if (active) setError(err?.message || "Unable to check your authenticator status.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [session.user.id, onVerified]);

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !factorId) return;
    if (!/^\d{6}$/.test(code.trim())) { setError("Enter the current 6-digit code from your authenticator app."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      let activeFactorId = factorId;
      if (mode === "enroll") {
        const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: activeFactorId });
        if (challengeError) throw challengeError;
        const { error: verifyError } = await supabase.auth.mfa.verify({
          factorId: activeFactorId,
          challengeId: challenge.id,
          code: code.trim()
        });
        if (verifyError) throw verifyError;
      } else {
        const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: activeFactorId });
        if (challengeError) throw challengeError;
        const { error: verifyError } = await supabase.auth.mfa.verify({
          factorId: activeFactorId,
          challengeId: challenge.id,
          code: code.trim()
        });
        if (verifyError) throw verifyError;
      }
      const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalError) throw aalError;
      if (aal.currentLevel !== "aal2") throw new Error("Authenticator verification did not complete. Please try again.");
      onVerified();
    } catch (err: any) {
      setError(err?.message || "The authenticator code could not be verified.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-wrap"><section className="login-card mfa-card">
    <div className="brand login-brand">FLEET<span>OS</span></div>
    <div className="eyebrow">MANDATORY ACCOUNT SECURITY</div>
    <div className="mfa-icon"><ShieldCheck size={28}/></div>
    <h1>{loading ? "Checking account security…" : mode === "enroll" ? "Set up your authenticator" : "Verify your identity"}</h1>
    <p className="muted">{mode === "enroll"
      ? "FleetOS requires an authenticator app before you can open your workspace. Use Google Authenticator, Microsoft Authenticator, 1Password or another TOTP app."
      : "Enter the current 6-digit code from one of your registered authenticator apps to continue."}</p>
    {loading && <div className="loading"><RefreshCw className="spin-icon" size={18}/> Preparing secure sign-in…</div>}
    {!loading && mode === "enroll" && qrCode && <div className="mfa-enrollment">
      <div className="mfa-qr"><img src={qrCode} alt="Authenticator setup QR code"/></div>
      <p>Scan this QR code in your authenticator app. Keep the secret private.</p>
      <label>Manual setup key</label><code className="mfa-secret">{secret}</code>
    </div>}
    {!loading && mode === "enroll" && !qrCode && factorId && <p className="muted">A pending authenticator setup already exists for this account. If you cannot access its original QR code, sign out and contact FleetOS support for account recovery.</p>}
    {!loading && mode === "verify" && factors.length > 1 && <label>Authenticator device<select value={factorId} onChange={e=>setFactorId(e.target.value)}>{factors.map(f=><option key={f.id} value={f.id}>{f.friendly_name || "Authenticator"}</option>)}</select></label>}
    {!loading && <form onSubmit={verify}>
      <label>6-digit authenticator code</label>
      <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="000000" required/>
      <button className="primary full" disabled={busy || !factorId || code.length!==6}>{busy ? "Verifying…" : mode === "enroll" ? "Verify & secure account" : "Verify & continue"}</button>
    </form>}
    {notice && <div className="alert success">{notice}</div>}
    {error && <div className="alert error">{error}</div>}
    <div className="mfa-foot"><Smartphone size={15}/> Authenticator codes work offline. FleetOS does not send SMS or charge for 2FA.</div>
    <button className="link-button" onClick={onSignOut}><LogOut size={15}/> Sign out</button>
  </section></main>;
}
