"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Box-only family login: login + password. Household members join via an owner-minted invite. */
export default function LoginPage() {
  const router = useRouter();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [invite, setInvite] = useState({ inviteCode: "", login: "", displayName: "", password: "" });

  async function post(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-stone-50 p-6">
      <h1 className="text-2xl font-bold tracking-tight">DonationFolio</h1>
      <p className="mb-6 text-sm text-stone-500">Private family records · box only · not tax advice</p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          post("/api/auth/login", { login, password });
        }}
        className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4"
      >
        <label className="block text-xs font-medium text-stone-600">
          Login
          <input
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            autoComplete="username"
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            required
          />
        </label>
        <label className="block text-xs font-medium text-stone-600">
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            required
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-2xl bg-stone-900 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>

      {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}

      <button type="button" onClick={() => setShowInvite((v) => !v)} className="mt-6 text-xs text-stone-500 underline">
        Have a family invite code?
      </button>
      {showInvite && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            post("/api/auth/redeem", invite);
          }}
          className="mt-3 space-y-2 rounded-2xl border border-dashed border-stone-300 bg-white p-4"
        >
          {(["inviteCode", "login", "displayName", "password"] as const).map((k) => (
            <input
              key={k}
              type={k === "password" ? "password" : "text"}
              placeholder={{ inviteCode: "Invite code", login: "Choose a login", displayName: "Your name", password: "Password (12+ chars)" }[k]}
              value={invite[k]}
              onChange={(e) => setInvite({ ...invite, [k]: e.target.value })}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              required={k !== "displayName"}
            />
          ))}
          <button type="submit" disabled={busy} className="w-full rounded-2xl border border-stone-300 py-2.5 text-sm font-semibold">
            Join household
          </button>
        </form>
      )}
    </div>
  );
}
