import { createHash, timingSafeEqual } from "node:crypto";
import {
	hostPerujuk,
	kelompokSumber,
	perangkat,
	rapikanPath,
	SKEMA_KUNJUNGAN,
	uaRobot,
} from "@/lib/seo/kunjungan";
import { createAdminClient } from "@/lib/supabase/admin";

/*
 * POST /api/website/kunjungan (DR-081, pola Atapura Ops D-157) — satu kunjungan halaman atau klik WhatsApp dari
 * fungsi website tetraphoto.com /api/kunjungan (server ke server, header `x-ops-secret` = WEBSITE_OPS_SECRET, sama
 * dengan jembatan artikel). Robot dibuang di sini juga (lapis kedua). IP tidak pernah sampai ke sini.
 */
export const dynamic = "force-dynamic";

function kunciCocok(dikirim: string | null, rahasia: string) {
	// Bandingkan hash berpanjang tetap supaya waktu perbandingan tidak membocorkan isi kunci.
	const a = createHash("sha256")
		.update(dikirim ?? "")
		.digest();
	const b = createHash("sha256").update(rahasia).digest();
	return timingSafeEqual(a, b);
}

/** Kota dari header Vercel (URL-encoded); isi rusak tidak boleh menggagalkan pencatatan. */
function kota(c: string | null | undefined) {
	if (!c) return null;
	try {
		return decodeURIComponent(c);
	} catch {
		return c;
	}
}

export async function POST(request: Request) {
	const rahasia = process.env.WEBSITE_OPS_SECRET;
	if (!rahasia)
		return Response.json(
			{ ok: false, galat: "WEBSITE_OPS_SECRET belum dipasang" },
			{ status: 503 },
		);
	if (!kunciCocok(request.headers.get("x-ops-secret"), rahasia))
		return Response.json({ ok: false, galat: "kunci salah" }, { status: 401 });

	const h = SKEMA_KUNJUNGAN.safeParse(await request.json().catch(() => null));
	if (!h.success)
		return Response.json(
			{ ok: false, galat: h.error.issues[0]?.message ?? "isi tidak sah" },
			{ status: 400 },
		);
	const k = h.data;
	if (uaRobot(k.ua)) return Response.json({ ok: true, dilewati: true });

	const path = rapikanPath(k.path);
	const source = kelompokSumber(k.ref, k.utm);
	const device = perangkat(k.ua);
	const db = createAdminClient();
	// Klik WhatsApp disimpan terpisah supaya angka kunjungan tidak membengkak.
	const { error } = k.event
		? await db.from("website_events").insert({
				event: k.event,
				label: k.label ?? null,
				path,
				source,
				device,
				visitor: k.visitor,
			})
		: await db.from("website_visits").insert({
				path,
				source,
				ref_host: hostPerujuk(k.ref),
				city: kota(k.city),
				country: k.country ?? null,
				device,
				visitor: k.visitor,
			});
	if (error) {
		console.error("[website/kunjungan] gagal simpan:", error.message);
		return Response.json({ ok: false, galat: "gagal simpan" }, { status: 500 });
	}
	return Response.json({ ok: true });
}
