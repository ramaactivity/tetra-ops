import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type KatalogRow = {
	id: string;
	kode: string;
	frame: "2R" | "4R" | "polaroid";
	landscape: boolean;
	/** Jenis acara (design_templates.category, nilai THEMES di template-studio). */
	tema: string | null;
	/** Gambar yang dilihat klien: berisi foto kalau ada, selain itu frame kosong. */
	path: string | null;
	previewUrl: string | null;
};

/**
 * Katalog frame berkode untuk klien (galeri /katalog/<token> + PDF-nya). Kode
 * rahasia di system_config design.katalog_link_token: ganti nilainya = link
 * lama mati tanpa deploy. null = kode salah.
 */
export async function loadKatalog(
	token: string,
): Promise<{ rows: KatalogRow[]; phone: string | null } | null> {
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
				"id, kode, frame_size, orientation, category, preview_path, preview_filled_path, preview_url",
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
		return null;
	if (tpl.error) throw new Error(tpl.error.message);
	return {
		rows: (tpl.data ?? []).map((t) => ({
			id: t.id as string,
			kode: t.kode as string,
			frame: t.frame_size as KatalogRow["frame"],
			landscape: t.orientation === "landscape",
			tema: (t.category as string | null) ?? null,
			path:
				(t.preview_filled_path as string | null) ??
				(t.preview_path as string | null) ??
				null,
			previewUrl: (t.preview_url as string | null) ?? null,
		})),
		phone: typeof biz.data?.value === "string" ? biz.data.value : null,
	};
}
