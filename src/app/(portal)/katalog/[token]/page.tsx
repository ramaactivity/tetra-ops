import { notFound } from "next/navigation";
import { KatalogGaleri } from "@/components/portal/katalog-galeri";
import { shownPath } from "@/lib/design/template-name";
import { signedUrls } from "@/lib/portal/design-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { toWaPhone } from "@/lib/whatsapp";

/**
 * Galeri katalog frame berkode, link tidak terdaftar (tidak ditautkan dari mana pun,
 * noindex dari layout portal). Kode rahasia di system_config design.katalog_link_token:
 * ganti nilainya = link lama mati tanpa deploy. Klien hanya melihat kode, bukan nama
 * template (nama internal bisa berisi nama klien lama).
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Katalog desain frame" };

export default async function KatalogPage({
	params,
}: {
	params: Promise<{ token: string }>;
}) {
	const { token } = await params;
	const admin = createAdminClient();
	const [cfg, tpl, biz] = await Promise.all([
		admin
			.from("system_config")
			.select("value")
			.eq("key", "design.katalog_link_token")
			.maybeSingle(),
		admin
			.from("design_templates")
			.select(
				"id, kode, frame_size, orientation, preview_path, preview_filled_path, preview_url",
			)
			.eq("is_active", true)
			.eq("booth_archived", false)
			.not("kode", "is", null)
			.order("sort"),
		admin
			.from("system_config")
			.select("value")
			.eq("key", "business_phone")
			.maybeSingle(),
	]);
	const secret = cfg.data?.value;
	if (typeof secret !== "string" || secret.length < 8 || secret !== token)
		notFound();
	if (tpl.error) throw new Error(tpl.error.message);
	const rows = tpl.data ?? [];
	// 6 jam: klien biasanya membuka link dari chat lalu menggulir lama.
	const urls = await signedUrls(
		rows.map((t) => shownPath(t)).filter((p): p is string => !!p),
		6 * 3600,
	);
	const items = rows
		.map((t) => ({
			kode: t.kode as string,
			frame: t.frame_size as "2R" | "4R" | "polaroid",
			landscape: t.orientation === "landscape",
			url:
				(t.preview_url as string | null) ??
				(shownPath(t) ? (urls.get(shownPath(t) as string) ?? null) : null),
		}))
		.filter((t): t is typeof t & { url: string } => !!t.url);
	return (
		<KatalogGaleri
			items={items}
			adminWa={
				typeof biz.data?.value === "string" ? toWaPhone(biz.data.value) : null
			}
		/>
	);
}
