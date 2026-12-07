import "server-only";
import { createHash } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import sharp from "sharp";
import { KatalogPdf, type KatalogPdfItem } from "@/components/pdf/katalog-pdf";
import { r2Get, r2Put } from "@/lib/storage/r2";
import type { KatalogRow } from "./katalog";

// Lebar gambar di PDF (px): cukup tajam di HP, total PDF tetap ±3 MB untuk dikirim lewat WA.
const LEBAR: Record<KatalogRow["frame"], number> = {
	"2R": 240,
	"4R": 320,
	polaroid: 300,
};
const VERSI = "v4"; // naikkan kalau tata letak PDF berubah → cache lama tidak dipakai

/**
 * PDF katalog dari data yang sama dengan galeri. Hasil disimpan di R2 per isi
 * katalog (kode + gambar): selama katalog tidak berubah, unduhan berikutnya instan.
 */
export async function katalogPdf(
	rows: KatalogRow[],
	phone: string | null,
): Promise<Uint8Array> {
	const pakai = rows.filter((r) => r.path);
	const key = createHash("sha1")
		.update(
			VERSI +
				(phone ?? "") +
				pakai.map((r) => `${r.kode}:${r.path}:${r.landscape}`).join("|"),
		)
		.digest("hex")
		.slice(0, 16);
	const cachePath = `templates/_katalog/${key}.pdf`;
	const hit = await r2Get(cachePath);
	if (hit) return hit.bytes;

	const items: KatalogPdfItem[] = [];
	for (let i = 0; i < pakai.length; i += 12) {
		const batch = await Promise.all(
			pakai.slice(i, i + 12).map(async (r) => {
				const f = await r2Get(r.path as string);
				if (!f) return null;
				const w = LEBAR[r.frame] * (r.landscape ? 2 : 1);
				const { data, info } = await sharp(f.bytes)
					.flatten({ background: "#ffffff" })
					.resize(w, w * 4, { fit: "inside", withoutEnlargement: true })
					.jpeg({ quality: 70, mozjpeg: true })
					.toBuffer({ resolveWithObject: true });
				return {
					kode: r.kode,
					frame: r.frame,
					landscape: r.landscape,
					src: `data:image/jpeg;base64,${data.toString("base64")}`,
					ratio: info.width / info.height,
				} satisfies KatalogPdfItem;
			}),
		);
		for (const b of batch) if (b) items.push(b);
	}
	const pdf = await renderToBuffer(<KatalogPdf items={items} phone={phone} />);
	await r2Put(cachePath, new Uint8Array(pdf), "application/pdf");
	return pdf;
}
