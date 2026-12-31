import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, supabaseConfigured } from "../lib/supabase";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabaseConfigured || !supabase) return <div className="min-h-screen bg-[#0B0D10] text-white grid place-items-center p-6"><div className="max-w-md space-y-3 text-center"><h1 className="text-2xl font-semibold">Connect FlowCut Studio</h1><p className="text-sm text-slate-400">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the deployment environment to enable secure accounts and cloud projects.</p></div></div>;
  if (loading) return <div className="min-h-screen bg-[#0B0D10] text-white grid place-items-center">Loading your workspace…</div>;
  if (session) return <div className="min-h-screen">{children}<button onClick={() => void supabase.auth.signOut()} className="fixed top-3 right-3 z-50 text-xs text-slate-400 hover:text-white">Sign out</button></div>;

  async function sendLink(event: React.FormEvent) {
    event.preventDefault(); setError("");
    const { error: authError } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin } });
    if (authError) setError(authError.message); else setSent(true);
  }

  return <main className="min-h-screen bg-[#0B0D10] text-[#F1F3F5] grid place-items-center p-6"><form onSubmit={sendLink} className="w-full max-w-sm rounded-2xl border border-[#2B3240] bg-[#12151A] p-7 space-y-5"><div><p className="text-xs uppercase tracking-[.2em] text-[#E5A93C]">FlowCut Studio</p><h1 className="mt-2 text-2xl font-semibold">Your video workspace</h1><p className="mt-2 text-sm text-slate-400">Sign in to securely save your projects and media in Supabase.</p></div><label className="block text-sm">Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-lg border border-[#343B49] bg-[#0B0D10] p-3 text-white outline-none focus:border-[#E5A93C]" placeholder="you@example.com"/></label><button className="w-full rounded-lg bg-[#E5A93C] px-4 py-3 font-semibold text-[#111]">{sent ? "Send another sign-in link" : "Email me a sign-in link"}</button>{sent&&<p className="text-sm text-emerald-400">Check your inbox for your secure sign-in link.</p>}{error&&<p className="text-sm text-red-400">{error}</p>}</form></main>;
}
