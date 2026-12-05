import { z } from "zod";
import { SEQ } from "@/components/portal/booking/logic";
import { todayWIB } from "@/lib/dates";
import { clientIp, rateLimit } from "@/lib/portal/auth";
import { sha256 } from "@/lib/portal/crypto";
import {
	hostPerujuk,
	kelompokSumber,
	perangkat,
	uaRobot,
} from "@/lib/seo/kunjungan";
import { createAdminClient } from "@/lib/supabase/admin";

/*
 * POST /api/portal/langkah (DR-091 P2 #15) — wizard booking.tetraphoto.com melapor layar yang dibuka → corong di
 * Website › Pengunjung. Publik (tanpa login), jadi: hanya nama layar yang dikenal, robot dibuang, 120 laporan/jam per
 * pengunjung. Pengunjung = kode acak harian dari IP + browser (pola DR-081); IP tidak disimpan.
 */
export const dynamic = "force-dynamic";

const SKEMA = z.object({
	// "rincian" = klik "Kirim rincian ke admin" (bukan layar).
	langkah: z.enum(["intro", ...SEQ, "done", "rincian"]),
	ref: z.string().max(500).nullish(),
	utm: z.string().max(100).nullish(),
});

export async function POST(request: Request) {
	const h = SKEMA.safeParse(
		await request
			.text()
			.then((t) => JSON.parse(t))
			.catch(() => null),
	);
	if (!h.success) return new Response(null, { status: 400 });
	const ua = request.headers.get("user-agent");
	if (uaRobot(ua)) return new Response(null, { status: 204 });

	const visitor = sha256(
		`${await clientIp()}|${ua}|${todayWIB()}|${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`,
	).slice(0, 32);
	if (!(await rateLimit(`langkah:${visitor}`, 120, 3600)))
		return new Response(null, { status: 204 });

	const { ref, utm, langkah } = h.data;
	// Dari tetraphoto.com (tombol "Booking online" membawa utm_source=website) = "Website"; kelompokSumber menganggap
	// situs sendiri "Langsung".
	const source =
		utm === "website" || hostPerujuk(ref) === "tetraphoto.com"
			? "Website"
			: kelompokSumber(ref, utm);
	const { error } = await createAdminClient()
		.from("website_events")
		.insert({
			event: "wizard",
			label: langkah,
			path: "/booking",
			source,
			device: perangkat(ua),
			visitor,
		});
	if (error) console.error("[portal/langkah] gagal simpan:", error.message);
	return new Response(null, { status: 204 });
}
