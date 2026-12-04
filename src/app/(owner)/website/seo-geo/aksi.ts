"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/get-user";
import { createClient } from "@/lib/supabase/server";

const HALAMAN = "/website/seo-geo";

async function wajibOwner() {
	const me = await getCurrentUser();
	if (!me) return null;
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner")
		return null;
	return me;
}

/** Tandai satu halaman sudah di-"Minta pengindeksan" di Search Console. Mengembalikan id untuk Batalkan. */
export async function aksiTandaiIndeks(
	path: string,
): Promise<{ ok: true; id: string } | { ok: false; pesan: string }> {
	const me = await wajibOwner();
	if (!me) return { ok: false, pesan: "Hanya owner yang bisa menandai." };
	if (!/^\/[\w\-/.]{0,200}$/.test(path))
		return {
			ok: false,
			pesan: "Alamat halaman tidak dikenal. Muat ulang halaman.",
		};
	const supabase = await createClient();
	const { data, error } = await supabase
		.from("website_index_requests")
		.insert({ path, user_id: me.profile.id })
		.select("id")
		.single();
	if (error) return { ok: false, pesan: `Gagal menyimpan: ${error.message}` };
	revalidatePath(HALAMAN);
	return { ok: true, id: String(data.id) };
}

/** Batalkan tanda yang salah pencet (hanya catatan 24 jam terakhir; RLS juga menjaga ini). */
export async function aksiBatalTandaiIndeks(
	id: string,
): Promise<{ ok: boolean }> {
	if (!(await wajibOwner()) || !/^\d+$/.test(id)) return { ok: false };
	const supabase = await createClient();
	const { data, error } = await supabase
		.from("website_index_requests")
		.delete()
		.eq("id", id)
		.gte("requested_at", new Date(Date.now() - 86_400_000).toISOString())
		.select("id");
	revalidatePath(HALAMAN);
	return { ok: !error && (data?.length ?? 0) > 0 };
}
