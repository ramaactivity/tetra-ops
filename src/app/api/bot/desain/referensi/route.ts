import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedBot } from "@/lib/bot-auth";
import {
	ReferensiBotSchema,
	terimaReferensiBot,
} from "@/lib/design/referensi-bot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/bot/desain/referensi — bot WA meneruskan gambar referensi desain
 * klien (DR-090, kontrak Hermes t_6c485d90). 200 {ok, tersimpan, id, alasan?};
 * wa_msg_id dobel = 200 idempoten. Bot menghapus salinan lokal hanya kalau
 * tersimpan:true. Logika: src/lib/design/referensi-bot.ts.
 */
export async function POST(req: NextRequest) {
	if (!isAuthorizedBot(req))
		return NextResponse.json(
			{ ok: false, error: "unauthorized" },
			{ status: 401 },
		);
	const parsed = ReferensiBotSchema.safeParse(
		await req.json().catch(() => null),
	);
	if (!parsed.success)
		return NextResponse.json(
			{
				ok: false,
				error: "Body tidak valid",
				issues: parsed.error.issues.map(
					(i) => `${i.path.join(".")}: ${i.message}`,
				),
			},
			{ status: 400 },
		);
	try {
		return NextResponse.json(await terimaReferensiBot(parsed.data));
	} catch (e) {
		console.error("[api/bot/desain/referensi]", e);
		return NextResponse.json({ ok: false, error: "gagal" }, { status: 500 });
	}
}
