import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedBot } from "@/lib/bot-auth";
import { normalKode } from "@/lib/design/template-name";
import { signedUrl } from "@/lib/portal/design-server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/bot/frame?kode=4R-07 — bot WA mengecek kode frame dari katalog
 * sebelum mencatatnya (kontrak hermes-90, DR-088). Hanya template yang tampil
 * di etalase (aktif, tidak diarsip Booth). `katalog_siap` = sakelar owner
 * "Katalog berkode sudah lengkap" — selama false, kode tak dikenal jangan
 * dianggap salah ketik klien.
 */
export async function GET(req: NextRequest) {
	if (!isAuthorizedBot(req))
		return NextResponse.json(
			{ ok: false, error: "unauthorized" },
			{ status: 401 },
		);
	const kode = normalKode(req.nextUrl.searchParams.get("kode") ?? "");
	const admin = createAdminClient();
	const [tpl, cfg] = await Promise.all([
		kode
			? admin
					.from("design_templates")
					.select(
						"kode, name, frame_size, orientation, preview_url, preview_path",
					)
					.eq("kode", kode)
					.eq("is_active", true)
					.eq("booth_archived", false)
					.maybeSingle()
			: null,
		admin
			.from("system_config")
			.select("value")
			.eq("key", "design.katalog_kode_lengkap")
			.maybeSingle(),
	]);
	if (tpl?.error || cfg.error) {
		console.error("[api/bot/frame]", tpl?.error ?? cfg.error);
		return NextResponse.json({ ok: false, error: "gagal" }, { status: 500 });
	}
	const katalog_siap = cfg.data?.value === true;
	const t = tpl?.data;
	if (!t)
		return NextResponse.json({ ok: false, katalog_siap }, { status: 404 });
	return NextResponse.json({
		ok: true,
		kode: t.kode,
		nama: t.name,
		ukuran: t.frame_size,
		orientasi: t.orientation,
		preview_url:
			(t.preview_url as string | null) ??
			(await signedUrl(t.preview_path as string | null, 6 * 3600)),
		katalog_siap,
	});
}
