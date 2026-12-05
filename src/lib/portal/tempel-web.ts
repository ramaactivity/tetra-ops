/**
 * Kontrak kode_web (Hermes t_28b48c4d, Rama 5 Des 2026) — bagian murni. Bot WA mengirim `kode_web` (kode booking
 * web dari `booking_web` di POST /api/bot/klien) bersama bukti transfer atau booking chat. Ops menempelkannya ke
 * booking web itu supaya owner hanya melihat satu baris. Gagal tempel → `digabung_ke_web: false` + alasan; datanya
 * tetap masuk jalur biasa dan owner yang memutuskan.
 */
import { validDp } from "@/lib/portal/core";

/** "tp-ujq234 " → "UJQ234". Kode web = public_code 6 huruf/angka. */
export function normKodeWeb(v: string | null | undefined): string | null {
	const k = (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
	const m = /([A-Z0-9]{6})$/.exec(k);
	return m ? m[1] : null;
}

export type BookingWebLite = {
	status: string;
	event_id: string | null;
	is_demo: boolean;
	expires_at: string;
	quoted_total: number;
	/** 9 digit terakhir nomor terkait (keAntrean). */
	nomor: string[];
};

/** Syarat dasar dua jalur: booking terbuka, bukan demo, nomor pengirim milik booking ini. null = boleh. */
export function alasanBukanMilik(
	b: BookingWebLite | null,
	tailPengirim: string,
	now: Date,
): string | null {
	if (!b) return "kode booking web tidak ditemukan";
	if (b.is_demo) return "booking web ini data demo";
	if (b.event_id) return "booking web sudah jadi event";
	if (b.status !== "draft" && b.status !== "menunggu_konfirmasi")
		return `booking web berstatus ${b.status}`;
	if (b.status === "draft" && new Date(b.expires_at) < now)
		return "booking web sudah kedaluwarsa";
	if (tailPengirim.length !== 9)
		return "nomor WA pengirim tidak terbaca, tidak bisa dicocokkan";
	if (!b.nomor.includes(tailPengirim))
		return "nomor WA pengirim berbeda dengan nomor di booking web";
	return null;
}

/** Syarat tambahan bukti transfer → pengajuan DP web. null = boleh (RPC mengecek ulang secara atomik). */
export function alasanTolakBukti(g: {
	booking: BookingWebLite;
	nominal: number | null;
	bankAccountId: string | null;
	dpMin: number;
	/** Data wajib sebelum DP yang belum diisi klien (missingForDp). */
	kurang: string[];
	slotOk: boolean;
}): string | null {
	if (g.booking.status !== "draft")
		return "booking web sudah punya bukti lain yang menunggu dicek";
	if (!g.nominal) return "nominal transfer tidak terbaca";
	if (!g.bankAccountId)
		return "rekening tujuan tidak cocok dengan rekening Tetra";
	const dp = validDp(g.nominal, g.booking.quoted_total, g.dpMin);
	if (dp) return dp.toLowerCase();
	if (g.kurang.length)
		return `data booking web belum lengkap: ${g.kurang.join(", ")}`;
	if (!g.slotOk)
		return "slot tanggal & jam booking web sudah terisi acara lain";
	return null;
}
