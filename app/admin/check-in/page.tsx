"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Loader2, Search } from "lucide-react";
import { getAllEvents } from "@/lib/events";

interface Guest {
    _id: string;
    name: string;
    email?: string;
    phoneNumber?: string;
    organization?: string;
    position?: string;
    checkedIn?: boolean;
    checkedInAt?: string;
}

const DEFAULT_EVENT = "bal-lagos";
const REFRESH_MS = 15_000;

function CheckIn() {
    const router = useRouter();
    const params = useSearchParams();
    const event = params.get("event") || DEFAULT_EVENT;
    const events = useMemo(() => getAllEvents(), []);

    const [guests, setGuests] = useState<Guest[] | null>(null);
    const [query, setQuery] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const res = await fetch(`/api/check-in?event=${encodeURIComponent(event)}`, { cache: "no-store" });
            if (res.status === 401) {
                window.location.href = `/admin/login?from=${encodeURIComponent(`/admin/check-in?event=${event}`)}`;
                return;
            }
            if (!res.ok) throw new Error();
            const data = await res.json();
            setGuests(data.guests);
            setError("");
        } catch {
            setError("Can't reach the server. Showing the last list loaded.");
        }
    }, [event]);

    // Refreshes so every phone at the gate sees the others' check-ins.
    useEffect(() => {
        load();
        const timer = setInterval(load, REFRESH_MS);
        return () => clearInterval(timer);
    }, [load]);

    const setCheckedIn = async (guest: Guest, checkedIn: boolean) => {
        setSaving(guest._id);
        try {
            const res = await fetch("/api/check-in", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ id: guest._id, event, checkedIn }),
            });
            if (!res.ok) throw new Error();
            const data = await res.json();
            setGuests((list) => list?.map((g) => (g._id === guest._id ? { ...g, ...data.guest } : g)) ?? list);
            setError("");
        } catch {
            setError(`${guest.name} was not saved. Please try again.`);
        } finally {
            setSaving(null);
        }
    };

    const q = query.trim().toLowerCase();
    const visible = useMemo(() => {
        if (!guests) return [];
        if (!q) return guests;
        return guests.filter((g) =>
            [g.name, g.email, g.phoneNumber, g.organization].some((v) => v?.toLowerCase().includes(q)),
        );
    }, [guests, q]);

    const total = guests?.length ?? 0;
    const arrived = guests?.filter((g) => g.checkedIn).length ?? 0;

    return (
        <main className="min-h-screen bg-neutral-950 font-inter normal-case text-white">
            <header className="sticky top-0 z-10 border-b border-neutral-800 bg-neutral-950 px-4 py-3">
                <div className="mx-auto max-w-2xl space-y-3">
                    <div className="flex items-center justify-between gap-3">
                        <Link href="/admin" aria-label="Back to admin" className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center text-neutral-400 hover:text-white">
                            <ArrowLeft className="h-5 w-5" />
                        </Link>
                        <select
                            aria-label="Event"
                            value={event}
                            onChange={(e) => {
                                setGuests(null);
                                setQuery("");
                                router.replace(`/admin/check-in?event=${e.target.value}`);
                            }}
                            className="min-w-0 flex-1 truncate rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm"
                        >
                            {events.map((ev) => (
                                <option key={ev.slug} value={ev.slug}>{ev.name}</option>
                            ))}
                        </select>
                        <p className="shrink-0 text-right text-lg font-bold tabular-nums" aria-live="polite">
                            {arrived}<span className="text-sm font-normal text-neutral-400"> / {total}</span>
                        </p>
                    </div>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-500" />
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Name, email, phone or company"
                            aria-label="Search guests"
                            autoComplete="off"
                            className="w-full rounded-lg border border-neutral-800 bg-neutral-900 py-3 pl-10 pr-3 text-base placeholder:text-neutral-500 focus:border-neutral-500 focus:outline-none"
                        />
                    </div>
                    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
                </div>
            </header>

            <div className="mx-auto max-w-2xl px-4 py-2">
                {guests === null && !error && (
                    <div className="flex justify-center py-16 text-neutral-500"><Loader2 className="h-6 w-6 animate-spin" /></div>
                )}
                {guests !== null && visible.length === 0 && (
                    <p className="py-16 text-center text-neutral-400">
                        {q ? `No one on the list matches "${query.trim()}".` : "No registrations for this event."}
                    </p>
                )}
                <ul className="divide-y divide-neutral-900">
                    {visible.map((g) => (
                        <li key={g._id} className="flex items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                                <p className="truncate font-semibold">{g.name}</p>
                                <p className="truncate text-sm text-neutral-400">{g.organization || g.email}</p>
                                {g.checkedIn && g.checkedInAt && (
                                    <p className="text-sm text-emerald-400">
                                        In at {new Date(g.checkedInAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                                    </p>
                                )}
                            </div>
                            {g.checkedIn ? (
                                <button
                                    type="button"
                                    disabled={saving === g._id}
                                    onClick={() => setCheckedIn(g, false)}
                                    className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm text-neutral-400 hover:text-white disabled:opacity-50"
                                >
                                    <Check className="h-4 w-4 text-emerald-400" /> Undo
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    disabled={saving === g._id}
                                    onClick={() => setCheckedIn(g, true)}
                                    className="flex h-11 w-28 shrink-0 items-center justify-center rounded-lg bg-[#E53935] text-sm font-semibold text-white hover:bg-[#C62828] disabled:opacity-50"
                                >
                                    {saving === g._id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check in"}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            </div>
        </main>
    );
}

export default function CheckInPage() {
    return (
        <Suspense fallback={<main className="min-h-screen bg-neutral-950" />}>
            <CheckIn />
        </Suspense>
    );
}
