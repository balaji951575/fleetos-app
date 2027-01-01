import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Camera, KeyRound, Mail, ShieldCheck, UserRound, X } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

type Props = { session: Session; onClose: () => void; onSessionUpdated: (session: Session) => void };

export default function ProfileManager({ session, onClose, onSessionUpdated }: Props) {
  const user = session.user;
  const email = user.email || "";
  const [fullName, setFullName] = useState(String(user.user_metadata?.full_name || user.user_metadata?.name || ""));
  const [newEmail, setNewEmail] = useState(email);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [avatarUrl, setAvatarUrl] = useState(String(user.user_metadata?.avatar_url || ""));
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [mfaEnabled,setMfaEnabled]=useState(false); const [mfaEnrollId,setMfaEnrollId]=useState(""); const [mfaQr,setMfaQr]=useState(""); const [mfaSecret,setMfaSecret]=useState(""); const [mfaCode,setMfaCode]=useState("");

  const initials = (fullName || email || "U").trim().slice(0, 1).toUpperCase();
  useState(()=>{void supabase?.auth.mfa.listFactors().then(({data})=>setMfaEnabled(!!data?.totp?.some(f=>f.status==="verified")));return null;});
  const beginMfa=async()=>{if(!supabase)return;setBusy(true);setError("");const {data,error}=await supabase.auth.mfa.enroll({factorType:"totp",friendlyName:"FleetOS Owner Authenticator"});setBusy(false);if(error){setError(error.message);return;}setMfaEnrollId(data.id);setMfaQr(data.totp.qr_code);setMfaSecret(data.totp.secret);setMfaCode("");};
  const confirmMfa=async(event:FormEvent)=>{event.preventDefault();if(!supabase||!mfaEnrollId)return;setBusy(true);setError("");const {data:challenge,error:ce}=await supabase.auth.mfa.challenge({factorId:mfaEnrollId});if(ce){setBusy(false);setError(ce.message);return;}const {error}=await supabase.auth.mfa.verify({factorId:mfaEnrollId,challengeId:challenge.id,code:mfaCode.trim()});setBusy(false);if(error){setError(error.message);return;}setMfaEnabled(true);setMfaEnrollId("");setMfaQr("");setMfaSecret("");setMfaCode("");setMessage("Two-step verification is enabled for your owner account.");};
  const disableMfa=async()=>{if(!supabase)return;setBusy(true);const {data}=await supabase.auth.mfa.listFactors();const factor=data?.totp?.find(f=>f.status==="verified");if(!factor){setMfaEnabled(false);setBusy(false);return;}const {error}=await supabase.auth.mfa.unenroll({factorId:factor.id});setBusy(false);if(error){setError(error.message);return;}setMfaEnabled(false);setMessage("Two-step verification disabled.");};
  const syncSession = async () => { const { data } = await supabase!.auth.getSession(); if (data.session) onSessionUpdated(data.session); };
  const beginOtp = async () => {
    if (!supabase) return;
    setBusy(true); setError(""); setMessage("");
    const { error: otpError } = await supabase.auth.reauthenticate();
    setBusy(false);
    if (otpError) { setError(otpError.message); return; }
    setOtpSent(true);
    setMessage("A password reauthentication code has been sent to " + email + ". Enter it below when saving your new password.");
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(""); setMessage("");
    const { data, error: updateError } = await supabase.auth.updateUser({
      data: { full_name: fullName.trim() }
    });
    setBusy(false);
    if (updateError) { setError(updateError.message); return; }
    if (data.user) { await syncSession(); setMessage("Profile name updated successfully."); }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !otpSent) return;
    if (password.length < 8) { setError("Use at least 8 characters for your new password."); return; }
    if (password !== confirmPassword) { setError("The passwords do not match."); return; }
    setBusy(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.auth.updateUser({ password, nonce: otp.trim() });
    setBusy(false);
    if (updateError) { setError(updateError.message); return; }
    setPassword(""); setConfirmPassword(""); setOtp(""); setOtpSent(false);
    setMessage("Password changed successfully.");
  };

  const saveEmail = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const target = newEmail.trim().toLowerCase();
    if (!target || target === email.toLowerCase()) { setError("Enter a different email address."); return; }
    setBusy(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.auth.updateUser({ email: target });
    setBusy(false);
    if (updateError) { setError(updateError.message); return; }
    setMessage(`A confirmation message has been sent to ${target}. Your sign-in email changes after the email confirmation is completed.`);
  };

  const uploadAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !supabase) return;
    if (!file.type.startsWith("image/")) { setError("Choose an image file."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("Choose an image smaller than 5 MB."); return; }
    setAvatarBusy(true); setError(""); setMessage("");
    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${user.id}/avatar.${extension}`;
    const { error: uploadError } = await supabase.storage.from("profile-avatars").upload(path, file, {
      upsert: true, contentType: file.type, cacheControl: "3600"
    });
    if (uploadError) { setAvatarBusy(false); setError(uploadError.message); return; }
    const { data: publicData } = supabase.storage.from("profile-avatars").getPublicUrl(path);
    const url = `${publicData.publicUrl}?v=${Date.now()}`;
    const { data, error: metadataError } = await supabase.auth.updateUser({ data: { avatar_url: url } });
    setAvatarBusy(false);
    if (metadataError) { setError(metadataError.message); return; }
    setAvatarUrl(url);
    if (data.user) { await syncSession(); setMessage("Profile photo updated."); }
  };

  return <div className="modal-backdrop profile-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title">
      <button className="close" onClick={onClose} aria-label="Close profile"><X/></button>
      <div className="eyebrow">ACCOUNT MANAGEMENT</div>
      <h2 id="profile-title">My profile</h2>
      <div className="profile-photo-row">
        <div className="profile-photo">{avatarUrl ? <img src={avatarUrl} alt="Profile"/> : initials}</div>
        <div><b>{fullName || "Your profile"}</b><small>{email}</small>
          <label className="secondary profile-upload"><Camera size={15}/>{avatarBusy ? "Uploading…" : "Change photo"}<input type="file" accept="image/*" onChange={uploadAvatar} disabled={avatarBusy}/></label>
        </div>
      </div>
      <form className="profile-section" onSubmit={saveProfile}>
        <h3><UserRound size={16}/> Personal details</h3>
        <label>Display name<input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Your name"/></label>
        <button className="primary" disabled={busy}>Save profile</button>
      </form>
      <div className="profile-section"><h3><ShieldCheck size={16}/> Two-step verification (2FA)</h3><p className="profile-help">Protect your Owner Portal sign-in with a six-digit code from an authenticator app such as Google Authenticator or Microsoft Authenticator.</p>{mfaEnabled?<><div className="alert success">Authenticator verification is enabled.</div><button type="button" className="secondary" onClick={disableMfa} disabled={busy}>Disable 2-step verification</button></>:!mfaEnrollId?<button type="button" className="primary" onClick={beginMfa} disabled={busy}>Set up authenticator 2FA</button>:<form onSubmit={confirmMfa}><p className="profile-help">Scan this QR code in your authenticator app, then enter its six-digit code.</p>{mfaQr&&<img src={mfaQr.startsWith("data:")?mfaQr:"data:image/svg+xml;utf8,"+encodeURIComponent(mfaQr)} alt="Authenticator QR code" style={{width:190,height:190,background:"#fff",padding:10,borderRadius:10}}/>}<label>Manual setup key<input readOnly value={mfaSecret}/></label><label>6-digit code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/\\D/g,"").slice(0,6))} required/></label><button className="primary" disabled={busy||mfaCode.length!==6}>Verify and enable 2FA</button></form>}</div>
      <div className="profile-section">
        <h3><ShieldCheck size={16}/> Password security</h3>
        <p className="profile-help">Send a reauthentication OTP to your current email before changing your password. Email changes use Supabase confirmation emails.</p>
        <button className="secondary" onClick={beginOtp} disabled={busy}><Mail size={15}/> {busy ? "Sending code…" : otpSent ? "Resend password OTP" : "Send password OTP"}</button>
        {otpSent && <label>Reauthentication OTP<input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={otp} onChange={e => setOtp(e.target.value)} placeholder="Enter code from email" required/></label>}
      </div>
      <form className="profile-section" onSubmit={savePassword}>
        <h3><KeyRound size={16}/> Change password</h3>
        <label>New password<input type="password" minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        <label>Confirm new password<input type="password" minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required/></label>
        <button className="primary" disabled={!otpSent || !otp.trim() || busy}>Update password with OTP</button>
      </form>

      <form className="profile-section" onSubmit={saveEmail}>
        <h3><Mail size={16}/> Update email address</h3>
        <label>New email address<input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} required/></label>
        <button className="primary" disabled={busy}>Send email change confirmation</button>
        <p className="profile-help">The new address becomes active only after completing the confirmation sent by Supabase. Supabase sends a confirmation to the required email addresses before the new sign-in email becomes active.</p>
      </form>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      <div className="modal-actions"><button className="secondary" onClick={onClose}>Close</button></div>
    </section>
  </div>;
}
