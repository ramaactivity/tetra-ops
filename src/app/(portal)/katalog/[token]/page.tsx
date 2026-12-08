import { notFound } from "next/navigation";
import { KatalogGaleri } from "@/components/portal/katalog-galeri";
import { loadKatalog } from "@/lib/design/katalog";
import { signedUrls } from "@/lib/portal/design-server";
import { toWaPhone } from "@/lib/whatsapp";

/**
 * Galeri katalog frame berkode, link tidak terdaftar (tidak ditautkan dari mana pun,
 * noindex dari layout portal). Klien hanya melihat kode, bukan nama template (nama
 * internal bisa berisi nama klien lama).
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Katalog desain frame" };

export default async function KatalogPage({
	params,
}: {
	params: Promise<{ token: string }>;
}) {
	const { token } = await params;
	const k = await loadKatalog(token);
	if (!k) notFound();
	// 6 jam: klien biasanya membuka link dari chat lalu menggulir lama.
	const urls = await signedUrls(
		k.rows.map((t) => t.path).filter((p): p is string => !!p),
		6 * 3600,
	);
	const items = k.rows
		.map((t) => ({
			kode: t.kode,
			frame: t.frame,
			landscape: t.landscape,
			temas: t.temas,
			url: t.previewUrl ?? (t.path ? (urls.get(t.path) ?? null) : null),
		}))
		.filter((t): t is typeof t & { url: string } => !!t.url);
	return (
		<KatalogGaleri
			items={items}
			adminWa={k.phone ? toWaPhone(k.phone) : null}
		/>
	);
}
