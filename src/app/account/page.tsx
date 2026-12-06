"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/Nav";

type Me = { user: { login: string; displayName: string; role: string }; household: { name: string } };

export default function AccountPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.authenticated) setMe(d);
      });
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const isOwner = me?.user.role === "owner";

  return (
    <AppShell>
      <h1 className="mb-2 text-xl font-bold">Account</h1>
      <div className="rounded-2xl border border-stone-200 bg-white p-4 text-sm">
        <p className="font-medium">{me?.user.displayName || "…"}</p>
        <p className="text-stone-500">
          {me ? `${me.user.login} · ${me.user.role} · ${me.household.name} household` : ""}
        </p>
        <p className="mt-3 text-xs text-stone-400">Private family tool. Runs only on the box (127.0.0.1).</p>
        <button
          type="button"
          onClick={logout}
          className="mt-4 w-full rounded-2xl border border-stone-300 py-2.5 text-sm font-semibold"
        >
          Sign out
        </button>
      </div>
      {isOwner && (
        <div className="mt-4 space-y-2 rounded-2xl border border-stone-200 bg-white p-4 text-sm">
          <p className="font-semibold">Export everything (owner)</p>
          <a href="/api/export/csv" className="block rounded-xl border border-stone-300 px-3 py-2 text-center font-medium">
            All years · CSV
          </a>
          <a href="/api/export/photos" className="block rounded-xl border border-stone-300 px-3 py-2 text-center font-medium">
            Photos + CSV + JSON · ZIP
          </a>
        </div>
      )}
    </AppShell>
  );
}
