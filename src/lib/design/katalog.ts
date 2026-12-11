import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type KatalogRow = {
	id: string;
	kode: string;
	frame: "2R" | "4R" | "polaroid";
	landscape: boolean;
	/** Kategori (jenis acara) dari design_categories; satu frame boleh beberapa. */
	temas: string[];
	/** Gambar yang dilihat klien: berisi foto kalau ada, selain itu frame kosong. */
	path: string | null;
	/** Frame kosong (tanpa foto) — untuk bahan desain konten. */
	kosong: string | null;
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
		katalogRows(),
		admin
			.from("system_config")
			.select("value")
			.eq("key", "business_phone")
			.maybeSingle(),
	]);
	const secret = cfg.data?.value;
	if (typeof secret !== "string" || secret.length < 8 || secret !== token)
		return null;
	return {
		rows: tpl,
		phone: typeof biz.data?.value === "string" ? biz.data.value : null,
	};
}

/** Semua frame berkode aktif, urut katalog. Juga dipakai /api/studio-konten. */
export async function katalogRows(): Promise<KatalogRow[]> {
	const { data, error } = await createAdminClient()
		.from("design_templates")
		.select(
			"id, kode, frame_size, orientation, preview_path, preview_filled_path, preview_url, design_template_categories(design_categories(name))",
		)
		.eq("is_active", true)
		.eq("booth_archived", false)
		.not("kode", "is", null)
		.order("sort");
	if (error) throw new Error(error.message);
	return (data ?? []).map((t) => ({
		id: t.id as string,
		kode: t.kode as string,
		frame: t.frame_size as KatalogRow["frame"],
		landscape: t.orientation === "landscape",
		temas: (
			(t.design_template_categories as unknown as
				| { design_categories: { name: string } | null }[]
				| null) ?? []
		)
			.map((c) => c.design_categories?.name)
			.filter((n): n is string => !!n),
		path:
			(t.preview_filled_path as string | null) ??
			(t.preview_path as string | null) ??
			null,
		kosong: (t.preview_path as string | null) ?? null,
		previewUrl: (t.preview_url as string | null) ?? null,
	}));
}
