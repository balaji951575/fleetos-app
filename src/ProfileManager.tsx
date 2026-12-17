import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Camera, CheckCircle2, KeyRound, Mail, ShieldCheck, UserRound, X } from "lucide-react";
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
  const [verified, setVerified] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [avatarUrl, setAvatarUrl] = useState(String(user.user_metadata?.avatar_url || ""));
  const [avatarBusy, setAvatarBusy] = useState(false);

  const initials = (fullName || email || "U").trim().slice(0, 1).toUpperCase();
  const beginOtp = async () => {
    if (!supabase) return;
    setBusy(true); setError(""); setMessage("");
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false }
    });
    setBusy(false);
    if (otpError) { setError(otpError.message); return; }
    setOtpSent(true); setVerified(false);
    setMessage(`A one-time code has been sent to ${email}. Enter it below to verify your identity.`);
  };

  const verifyOtp = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(""); setMessage("");
    const { data, error: verifyError } = await supabase.auth.verifyOtp({ email, token: otp.trim(), type: "email" });
    setBusy(false);
    if (verifyError) { setError(verifyError.message); return; }
    if (!data.user || data.user.id !== user.id || !data.session) {
      await supabase.auth.signOut();
      setError("The verification code did not authenticate this profile. Please sign in again.");
      return;
    }
    onSessionUpdated(data.session);
    setVerified(true);
    setMessage("Email OTP verified. You can now save protected account changes.");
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
    if (data.user) setMessage("Profile name updated successfully.");
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !verified) return;
    if (password.length < 8) { setError("Use at least 8 characters for your new password."); return; }
    if (password !== confirmPassword) { setError("The passwords do not match."); return; }
    setBusy(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) { setError(updateError.message); return; }
    setPassword(""); setConfirmPassword("");
    setMessage("Password changed successfully.");
  };

  const saveEmail = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !verified) return;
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
    if (data.user) setMessage("Profile photo updated.");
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
      <div className="profile-section">
        <h3><ShieldCheck size={16}/> Verify with email OTP</h3>
        <p className="profile-help">A code is sent to your current sign-in email before changing your password or email address.</p>
        {!otpSent ? <button className="secondary" onClick={beginOtp} disabled={busy}><Mail size={15}/> {busy ? "Sending code…" : "Send verification code"}</button> :
          <form onSubmit={verifyOtp} className="profile-otp-form">
            <label>6-digit verification code<input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={otp} onChange={e => setOtp(e.target.value)} placeholder="Enter email OTP" required/></label>
            <div className="profile-inline-actions"><button className="primary" disabled={busy || !otp.trim()}>{busy ? "Verifying…" : "Verify OTP"}</button><button type="button" className="link-button" onClick={beginOtp} disabled={busy}>Resend code</button></div>
          </form>}
        {verified && <div className="profile-verified"><CheckCircle2 size={15}/> Identity verified</div>}
      </div>
      <form className="profile-section" onSubmit={savePassword}>
        <h3><KeyRound size={16}/> Change password</h3>
        <label>New password<input type="password" minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required disabled={!verified}/></label>
        <label>Confirm new password<input type="password" minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required disabled={!verified}/></label>
        <button className="primary" disabled={!verified || busy}>Update password</button>
      </form>
      <form className="profile-section" onSubmit={saveEmail}>
        <h3><Mail size={16}/> Update email address</h3>
        <label>New email address<input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} required disabled={!verified}/></label>
        <button className="primary" disabled={!verified || busy}>Send email change confirmation</button>
        <p className="profile-help">The new address becomes active only after completing the confirmation sent by Supabase. Depending on your Auth security settings, confirmation may also be required at your current address.</p>
      </form>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      <div className="modal-actions"><button className="secondary" onClick={onClose}>Close</button></div>
    </section>
  </div>;
}
