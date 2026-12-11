import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { arsipOtomatis } from "@/lib/foto-arsip";
import { createAdminClient } from "@/lib/supabase/admin";
import { isoDateUTC, wibNow } from "@/lib/telegram/digest";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Harian (vercel.json): jaring pengaman arsip foto — acara yang galeri Booth-nya
 * dihapus ≤ 14 hari lagi dan belum punya arsip pilihan Studio Konten → simpan
 * 10 foto merata ke R2 Ops (DR-099).
 */
export async function GET(request: Request) {
	if (!isAuthorizedCron(request))
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	try {
		return NextResponse.json({
			ok: true,
			...(await arsipOtomatis(createAdminClient(), isoDateUTC(wibNow()))),
		});
	} catch (e) {
		return NextResponse.json(
			{ ok: false, error: e instanceof Error ? e.message : String(e) },
			{ status: 500 },
		);
	}
}
