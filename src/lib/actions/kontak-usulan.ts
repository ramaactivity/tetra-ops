"use server";

import { revalidatePath } from "next/cache";
import { ensureVendorContact } from "@/lib/actions/vendors";
import { getCurrentUser } from "@/lib/auth/get-user";
import { parseExtraPics } from "@/lib/events/extra-pics";
import { rapikanNomor } from "@/lib/format";
import { selesaikanNotif } from "@/lib/kontak-usulan/server";
import { phoneTail } from "@/lib/portal/vendor-signup-core";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Keputusan owner atas "Kontak belum terdaftar" (DR-064). Hanya di sini data
 * event berubah; tidak ada pesan ke siapa pun. Tulis lewat admin client
 * (RLS kontak_usulan hanya membuka SELECT owner).
 */

type Hasil = { ok: true } | { ok: false; error: string; gantiDari?: string };

async function requireOwnerLevel() {
	const me = await getCurrentUser();
	if (!me) throw new Error("Unauthorized");
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner")
		throw new Error("Forbidden — owner-level only");
	return me;
}

async function loadTerbuka(id: string) {
	const { data } = await createAdminClient()
		.from("kontak_usulan")
		.select("id, nomor, nama_kontak, nama_wa, status")
		.eq("id", id)
		.maybeSingle();
	if (!data) return "Usulan tidak ditemukan.";
	if (data.status !== "terbuka") return "Usulan ini sudah diputuskan.";
	if (!data.nomor)
		return "Nomor WA kontak ini tidak diketahui bot (hanya ID WhatsApp) — tambahkan manual dari halaman event.";
	return data as {
		id: string;
		nomor: string;
		nama_kontak: string | null;
		nama_wa: string | null;
	};
}

/**
 * Jadikan WA klien (events.klien_wa) atau PIC cadangan (extra_pics).
 * WA klien yang sudah terisi nomor lain hanya diganti dengan `ganti`, dan
 * nomor lamanya pindah ke PIC cadangan (tidak hilang);
 * WA Pembooking (client_wa) tidak pernah diubah dari sini.
 */
export async function tambahkanKontak(
	id: string,
	eventId: string,
	peran: "klien" | "pic",
	ganti = false,
): Promise<Hasil> {
	const me = await requireOwnerLevel();
	const u = await loadTerbuka(id);
	if (typeof u === "string") return { ok: false, error: u };
	const admin = createAdminClient();
	const { data: ev } = await admin
		.from("events")
		.select(
			"id, project_id, client_wa, klien_wa, extra_pics, status, deleted_at",
		)
		.eq("id", eventId)
		.maybeSingle();
	if (!ev || ev.deleted_at || ev.status === "cancelled")
		return { ok: false, error: "Event tidak ditemukan atau sudah dibatalkan." };
	const nomor = rapikanNomor(u.nomor);
	const pics = parseExtraPics(ev.extra_pics);
	const adaDiPic = (n: string) =>
		pics.some((p) => phoneTail(p.wa) === phoneTail(n));

	if (peran === "klien") {
		// Nomor ini masuk WA klien (pemilik acara). WA Pembooking (client_wa:
		// tagihan & pengingat) tidak pernah ditimpa dari sini (audit kontak 5 Des).
		const sama = (x: unknown) =>
			phoneTail(x as string | null) === phoneTail(nomor);
		const lama = (ev.klien_wa as string | null)?.trim() || null;
		if (!sama(ev.client_wa) && !sama(lama)) {
			if (lama && !ganti)
				return {
					ok: false,
					error: `Event ini sudah punya WA klien ${lama}.`,
					gantiDari: lama,
				};
			const simpanLama = lama && !adaDiPic(lama);
			if (simpanLama && pics.length >= 5)
				return {
					ok: false,
					error: `PIC cadangan sudah 5, nomor klien lama ${lama} tidak bisa dipindah ke sana — hapus salah satu PIC dulu.`,
				};
			if (simpanLama) pics.push({ name: "WA klien lama", wa: lama });
			const { error } = await admin
				.from("events")
				.update({
					klien_wa: nomor,
					...(simpanLama ? { extra_pics: pics } : {}),
				})
				.eq("id", eventId);
			if (error) return { ok: false, error: error.message };
		}
	} else {
		if (!adaDiPic(nomor)) {
			if (pics.length >= 5)
				return {
					ok: false,
					error: "PIC cadangan event ini sudah 5 — hapus salah satu dulu.",
				};
			pics.push({
				name: (u.nama_kontak ?? u.nama_wa ?? "Kontak WA").slice(0, 120),
				wa: nomor,
			});
			const { error } = await admin
				.from("events")
				.update({ extra_pics: pics })
				.eq("id", eventId);
			if (error) return { ok: false, error: error.message };
		}
	}
	const { error } = await admin
		.from("kontak_usulan")
		.update({
			status: "ditambahkan",
			event_id: eventId,
			peran,
			ditutup_oleh: me.profile.id,
			ditutup_at: new Date().toISOString(),
			updated_at: new Date().toISOString(),
		})
		.eq("id", id);
	if (error) return { ok: false, error: error.message };
	await selesaikanNotif(admin, id);
	revalidatePath("/operations/booking-masuk");
	revalidatePath(`/operations/${ev.project_id}`);
	return { ok: true };
}

/** Nama vendor aktif untuk pilihan "Nomor WO/EO". */
export async function pilihanVendor(): Promise<string[]> {
	await requireOwnerLevel();
	const { data } = await createAdminClient()
		.from("contacts")
		.select("name")
		.eq("type", "vendor")
		.eq("is_active", true)
		.order("name");
	return (data ?? []).map((v) => v.name as string);
}

/**
 * Nomor WO/EO (DR-082): rekanan yang membawa klien, bukan klien/PIC acara.
 * Nomor masuk master vendor — vendor baru dibuat dengan nomor ini sebagai
 * nomor utama (yang dibaca bot), vendor lama mendapat PIC baru. Event dan
 * tagihannya tidak disentuh.
 */
export async function jadikanVendor(
	id: string,
	namaVendor: string,
): Promise<Hasil> {
	const me = await requireOwnerLevel();
	const nama = namaVendor.trim().slice(0, 160);
	if (!nama) return { ok: false, error: "Isi nama WO/EO dulu." };
	const u = await loadTerbuka(id);
	if (typeof u === "string") return { ok: false, error: u };
	const admin = createAdminClient();
	const nomor = rapikanNomor(u.nomor);
	const vendorId = await ensureVendorContact(
		{
			name: nama,
			pic_name: u.nama_wa ?? u.nama_kontak ?? nama,
			pic_contact: nomor,
		},
		admin,
	);
	if (!vendorId) return { ok: false, error: "Gagal menyimpan vendor." };
	// Vendor lama tanpa nomor utama → nomor ini jadi nomor utamanya.
	await admin
		.from("contacts")
		.update({ phone: nomor })
		.eq("id", vendorId)
		.is("phone", null);
	const { error } = await admin
		.from("kontak_usulan")
		.update({
			status: "ditambahkan",
			peran: "wo",
			ditutup_oleh: me.profile.id,
			ditutup_at: new Date().toISOString(),
			updated_at: new Date().toISOString(),
		})
		.eq("id", id);
	if (error) return { ok: false, error: error.message };
	await selesaikanNotif(admin, id);
	revalidatePath("/operations/booking-masuk");
	revalidatePath("/vendors");
	return { ok: true };
}

/** Bukan klien → ditutup dan tidak diusulkan lagi untuk nomor ini. */
export async function tandaiBukanKlien(id: string): Promise<Hasil> {
	const me = await requireOwnerLevel();
	const admin = createAdminClient();
	const { error } = await admin
		.from("kontak_usulan")
		.update({
			status: "bukan_klien",
			ditutup_oleh: me.profile.id,
			ditutup_at: new Date().toISOString(),
			updated_at: new Date().toISOString(),
		})
		.eq("id", id)
		.eq("status", "terbuka");
	if (error) return { ok: false, error: error.message };
	await selesaikanNotif(admin, id);
	revalidatePath("/operations/booking-masuk");
	return { ok: true };
}

/** Batalkan "Bukan klien" → usulan terbuka lagi dan nomornya diusulkan lagi. */
export async function batalkanBukanKlien(id: string): Promise<Hasil> {
	await requireOwnerLevel();
	const { data, error } = await createAdminClient()
		.from("kontak_usulan")
		.update({
			status: "terbuka",
			ditutup_oleh: null,
			ditutup_at: null,
			updated_at: new Date().toISOString(),
		})
		.eq("id", id)
		.eq("status", "bukan_klien")
		.select("id");
	if (error) return { ok: false, error: error.message };
	if (!data?.length)
		return {
			ok: false,
			error: "Usulan ini sudah tidak berstatus bukan klien.",
		};
	revalidatePath("/operations/booking-masuk");
	return { ok: true };
}
