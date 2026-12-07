import { loadKatalog } from "@/lib/design/katalog";
import { katalogPdf } from "@/lib/design/katalog-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Pertama kali (cache R2 kosong) menyusun ±170 gambar.
export const maxDuration = 60;

/** PDF katalog frame, kode rahasia sama dengan galeri /katalog/<token>. */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ token: string }> },
) {
	const { token } = await params;
	const k = await loadKatalog(token);
	if (!k) return new Response("Tidak ditemukan", { status: 404 });
	const pdf = await katalogPdf(k.rows, k.phone);
	return new Response(new Uint8Array(pdf), {
		headers: {
			"Content-Type": "application/pdf",
			"Content-Disposition":
				'inline; filename="Katalog Frame Tetra Photobooth.pdf"',
			"Cache-Control": "private, no-store",
			"X-Robots-Tag": "noindex",
		},
	});
}
