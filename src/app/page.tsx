"use client";
import { useEffect, useState } from "react";

export default function Home() {
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [mode,setMode]=useState<"register"|"login">("register");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [locationConsent,setLocationConsent]=useState(true);
  useEffect(() => {
    let active = true;

    void fetch("/api/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locationConsent: false })
    }).catch(() => {});

    const heartbeat = window.setInterval(() => {
      if (active) {
        void fetch("/api/heartbeat", { method: "POST" }).catch(() => {});
      }
    }, 30000);

    return () => {
      active = false;
      window.clearInterval(heartbeat);
    };
  }, []);

  async function submit(e:React.FormEvent) {
    e.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      const r=await fetch(`/api/auth/${mode}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:username.trim(),password})});
      const d=await r.json();
      if(!r.ok){setError(d.error||"The request could not be completed.");return;}
      window.localStorage.setItem("fgc_location_consent", locationConsent ? "yes" : "no");
      const visitResponse = await fetch("/api/visit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({locationConsent})});
      if (!visitResponse.ok) { const visitError = await visitResponse.json().catch(()=>({})); throw new Error(visitError.error || "Visitor tracking could not be initialized."); }
      setNotice(mode==="register"?"Account created successfully. Opening messages…":"Signed in successfully. Opening messages…");
      window.setTimeout(()=>window.location.href="/chat",650);
    } catch { setError("A network error occurred. Please try again."); }
    finally { setBusy(false); }
  }

  return <main className="publicShell">
    <header className="publicHeader"><a className="brand" href="/">Private Chat</a><span className="headerNote">A simple place to talk</span></header>
    <section className="welcome">
      <div className="welcomeCopy"><div className="eyebrow">PRIVATE MESSAGING</div><h1>Stay in touch.<br/><span>Keep it simple.</span></h1><p>Create an account or sign in to start a private conversation.</p></div>
      <form className="authCard" onSubmit={submit}>
        <div className="switch"><button type="button" className={mode==="register"?"active":""} onClick={()=>{setMode("register");setError("");setNotice("");}}>Create account</button><button type="button" className={mode==="login"?"active":""} onClick={()=>{setMode("login");setError("");setNotice("");}}>Sign in</button></div>
        <label htmlFor="username">Username</label><input id="username" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} placeholder="Choose a unique username" minLength={3} maxLength={24} required/>
        <label htmlFor="password">Password</label><input id="password" autoComplete={mode==="register"?"new-password":"current-password"} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required/>
        <button className="primary" disabled={busy}>{busy?"Please wait…":mode==="register"?"Create account":"Sign in"}</button>
        {notice&&<p className="successMessage" role="status">{notice}</p>}{error&&<p className="error" role="alert">{error}</p>}
        {/* <label className="locationConsent"><input type="checkbox" checked={locationConsent} onChange={e=>setLocationConsent(e.target.checked)}/> I agree to share my approximate IP-based location with the site administrator. This is not GPS and may be inaccurate.</label> */}
        {mode==="register"&&<p className="formHint">Usernames must be unique. Passwords must contain at least 8 characters.</p>}
      </form>
    </section><footer className="publicFooter">Private Chat</footer>
  </main>;
}
