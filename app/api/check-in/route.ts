// app/api/check-in/route.ts
//
// Gate check-in against an event's registrations. Admin session required on
// both methods. The session is checked here rather than in middleware because
// middleware only gates GETs on the data routes.

import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import clientPromise from '@/lib/mongodb';
import { COOKIE_NAME, verifyAdminSession } from '@/lib/admin-auth';

async function isAdmin(request: NextRequest): Promise<boolean> {
    return Boolean(await verifyAdminSession(request.cookies.get(COOKIE_NAME)?.value));
}

async function registrations() {
    const client = await clientPromise;
    return client.db('eventRegistrations').collection('registrations');
}

export async function GET(request: NextRequest) {
    if (!(await isAdmin(request))) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const event = request.nextUrl.searchParams.get('event');
    if (!event) return NextResponse.json({ error: 'event is required' }, { status: 400 });

    const collection = await registrations();
    const rows = await collection
        .find({ event })
        .project({ name: 1, email: 1, phoneNumber: 1, organization: 1, position: 1, checkedIn: 1, checkedInAt: 1 })
        .sort({ name: 1 })
        .toArray();

    // These fields come from a public form. A non-string value in one record
    // must not be able to crash the screen for everyone working the gate.
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    const guests = rows.map((r) => ({
        _id: String(r._id),
        name: text(r.name) || text(r.email) || 'Unnamed guest',
        email: text(r.email),
        phoneNumber: text(r.phoneNumber),
        organization: text(r.organization),
        position: text(r.position),
        checkedIn: r.checkedIn === true,
        checkedInAt: r.checkedInAt ?? null,
    }));

    return NextResponse.json({ guests }, { headers: { 'cache-control': 'no-store' } });
}

export async function PUT(request: NextRequest) {
    if (!(await isAdmin(request))) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    let body: { id?: unknown; event?: unknown; checkedIn?: unknown };
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'invalid json' }, { status: 400 });
    }

    const { id, event, checkedIn } = body;
    if (typeof id !== 'string' || !ObjectId.isValid(id) || typeof event !== 'string' || typeof checkedIn !== 'boolean') {
        return NextResponse.json({ error: 'id, event and checkedIn are required' }, { status: 400 });
    }

    // The end state is sent, not toggled, so two phones tapping the same guest
    // cannot undo each other. A guest already checked in keeps their first time.
    const collection = await registrations();
    const _id = new ObjectId(id);
    const result = checkedIn
        ? await collection.updateOne({ _id, event, checkedIn: { $ne: true } }, { $set: { checkedIn: true, checkedInAt: new Date() } })
        : await collection.updateOne({ _id, event }, { $set: { checkedIn: false }, $unset: { checkedInAt: '' } });

    if (result.matchedCount === 0) {
        const exists = await collection.findOne({ _id, event }, { projection: { _id: 1 } });
        if (!exists) return NextResponse.json({ error: 'guest not found' }, { status: 404 });
    }

    const guest = await collection.findOne({ _id, event }, { projection: { checkedIn: 1, checkedInAt: 1 } });
    return NextResponse.json({ guest });
}
