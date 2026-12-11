import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-user";
import { r2SignedUrl } from "@/lib/storage/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/berkas/<owner|tim>/… — berkas privat di R2 (DR-066). "owner" hanya
 * owner; "tim" owner + crew. Tanpa link publik.
 */
export async function GET(
	_req: NextRequest,
	ctx: { params: Promise<{ key: string[] }> },
) {
	const me = await getCurrentUser();
	const { key } = await ctx.params;
	const kelompok = key[0];
	const role = me?.profile.role;
	const owner = role === "owner" || role === "super_admin";
	const boleh =
		kelompok === "owner"
			? owner
			: kelompok === "tim"
				? owner || role === "crew"
				: false;
	if (!me || !boleh)
		return new NextResponse("Tidak diizinkan", { status: 403 });
	if (key.some((k) => k === ".." || k === ""))
		return new NextResponse("Tidak ada", { status: 404 });
	// Izin dicek di sini; isi file diambil browser langsung dari R2 lewat URL
	// bertanda tangan (1 jam). Dulu file dialirkan lewat fungsi Vercel —
	// bandwidth + durasi fungsi Vercel terpakai padahal egress R2 gratis.
	// Pengalihan boleh disimpan browser 50 menit (< masa berlaku tanda tangan),
	// jadi gambar yang sama tidak memanggil server lagi.
	return new NextResponse(null, {
		status: 302,
		headers: {
			Location: r2SignedUrl(`berkas/${key.join("/")}`, 3600),
			"Cache-Control": "private, max-age=3000",
		},
	});
}
