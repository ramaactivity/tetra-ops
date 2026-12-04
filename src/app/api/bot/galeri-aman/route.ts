import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedBot } from "@/lib/bot-auth";
import { EXPIRY_KINDS } from "@/lib/gallery-thanks";
import { createAdminClient } from "@/lib/supabase/admin";
import { toWaPhone } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/bot/galeri-aman {wa} — bot WA: klien membalas pengingat galeri
 * bahwa fotonya sudah di-download/di-backup (owner 4 Des). Setiap event yang
 * 10 hari terakhir mengirim pengingat galeri ke nomor itu ditandai
 * `galeri_aman` → runGalleryExpiry tidak mengirim sisa pengingatnya.
 */
export async function POST(req: NextRequest) {
	if (!isAuthorizedBot(req))
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const json = (await req.json().catch(() => null)) as { wa?: unknown } | null;
	const wa = typeof json?.wa === "string" ? toWaPhone(json.wa) : "";
	if (!/^628\d{7,12}$/.test(wa))
		return NextResponse.json({ error: "wa tidak valid" }, { status: 400 });
	const admin = createAdminClient();
	const { data, error } = await admin
		.from("event_messages")
		.select("event_id")
		.eq("target", wa)
		.in("kind", EXPIRY_KINDS)
		.gte("sent_at", new Date(Date.now() - 10 * 86_400_000).toISOString());
	if (error)
		return NextResponse.json({ error: error.message }, { status: 500 });
	const ids = [...new Set((data ?? []).map((r) => r.event_id as string))];
	if (ids.length) {
		const { error: ue } = await admin.from("event_messages").upsert(
			ids.map((event_id) => ({ event_id, kind: "galeri_aman", target: wa })),
			{ onConflict: "event_id,kind,target", ignoreDuplicates: true },
		);
		if (ue) return NextResponse.json({ error: ue.message }, { status: 500 });
	}
	return NextResponse.json({ ok: true, event: ids.length });
}
