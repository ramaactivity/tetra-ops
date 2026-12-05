/**
 * Ucapan terima kasih + link galeri Booth ke klien setelah acara (permintaan
 * owner 2026-10-09 lewat Hermes, template A; tanpa doa/penutup sejak 11 Nov — usulan
 * CS Mintet #47, gaya pesan Rama; teks baru + ajakan ulasan Google dari Rama 5 Des). Bagian murni: jadwal,
 * teks, daftar penerima. Pengambil data & pengirim di gallery-thanks-run.ts.
 */
import { isLikelyWaPhone, toWaPhone } from "@/lib/whatsapp";

const MIN = 60_000;

/**
 * Kirim = max(17.00 WIB hari H, selesai + 60 menit) — malam pun tetap malam itu.
 * Galeri belum ada foto → coba lagi sampai batas: selesai + 4 jam, tapi paling
 * cepat 2 jam setelah jam kirim (acara pagi: jam kirimnya baru 17.00).
 */
export function galleryWindow(
	event_date: string,
	endMs: number,
): { sendAt: number; deadline: number } {
	const five = Date.parse(`${event_date}T17:00:00+07:00`);
	const sendAt = Math.max(five, endMs + 60 * MIN);
	return { sendAt, deadline: Math.max(endMs + 240 * MIN, sendAt + 120 * MIN) };
}

type Kind =
	| "wedding"
	| "engagement"
	| "birthday"
	| "corporate"
	| "wisuda"
	| "lain";

export function kindOf(category: string | null): Kind {
	const c = (category ?? "").toLowerCase();
	if (/wedding|akad|resepsi|nikah/.test(c)) return "wedding";
	if (/engage|lamaran|tunangan/.test(c)) return "engagement";
	if (/birthday|ulang|sweet/.test(c)) return "birthday";
	if (
		/corporate|gathering|instansi|keagamaan|komunitas|expo|event|kantor/.test(c)
	)
		return "corporate";
	if (/wisuda|graduat|sekolah|lulus/.test(c)) return "wisuda";
	return "lain";
}

const BULAN = [
	"Januari",
	"Februari",
	"Maret",
	"April",
	"Mei",
	"Juni",
	"Juli",
	"Agustus",
	"September",
	"Oktober",
	"November",
	"Desember",
];
function tanggal(iso: string): string {
	const d = new Date(Date.parse(iso) + 7 * 3600_000);
	return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "Kak <nama>", kecuali nama sudah membawa sapaan (Teh Puput, Bu Rina, …). */
export function sapa(nama: string | null): string {
	const n = nama?.trim();
	if (!n) return "Kak";
	return /^(kak|teh|mbak|mba|bu|ibu|pak|bapak|mas|bang|om|tante|kang|ci|ko)\b/i.test(
		n,
	)
		? n
		: `Kak ${n}`;
}

/**
 * Link "Minta ulasan" Google Business Profile Tetra. Sama dengan `reviewUrl` di
 * setelan promo Booth (halaman tamu); kalau di sana diganti, ganti juga di sini.
 */
export const ULASAN_GOOGLE = "https://g.page/r/CUeCL25ZYT9eEAI/review";

/** Kalimat pembuka per jenis acara (contoh wedding dari Rama 5 Des; jenis lain disesuaikan). */
const PEMBUKA: Record<Kind, string> = {
	wedding:
		"Makasih banyak ya sudah seru-seruan bareng Tetra Photobooth di hari bahagia kalian. Selamat menempuh hidup baru!",
	engagement:
		"Makasih banyak ya sudah seru-seruan bareng Tetra Photobooth di hari lamaran kalian. Selamat ya untuk lamarannya!",
	// Yang berulang tahun sering bukan yang chat (anak/keluarga): tanpa ucapan selamat.
	birthday:
		"Makasih banyak ya sudah seru-seruan bareng Tetra Photobooth di acara ulang tahunnya hari ini.",
	corporate:
		"Makasih banyak ya sudah mempercayakan photobooth acaranya hari ini ke Tetra.",
	wisuda:
		"Makasih banyak ya sudah seru-seruan bareng Tetra Photobooth di acara wisudanya hari ini. Selamat untuk para wisudawan!",
	lain: "Makasih banyak ya sudah seru-seruan bareng Tetra Photobooth di acaranya hari ini.",
};

const BAGIKAN: Record<Kind, string> = {
	wedding: "keluarga atau teman-teman",
	engagement: "keluarga atau teman-teman",
	birthday: "keluarga atau teman-teman",
	corporate: "peserta & tim",
	wisuda: "teman & keluarga",
	lain: "keluarga atau teman-teman",
};

export function composeKlien(input: {
	panggilan: string | null;
	category: string | null;
	nama: string | null;
	galleryUrl: string;
	expiresAt: string | null;
}): string {
	const k = kindOf(input.category);
	const pasangan = k === "wedding" || k === "engagement";
	const salam = sapa(input.panggilan);
	const kak = salam.split(" ")[0]; // "Kak" / "Bu" / "Teh" … ikut sapaan pembuka
	return [
		`Halo ${salam} 👋`,
		"",
		PEMBUKA[k],
		"",
		"Semua foto photobooth-nya sudah beres dan bisa langsung dilihat atau diunduh di sini:",
		input.galleryUrl,
		"",
		`Di dalamnya bisa download semua sekaligus, tandai foto favorit, terus tinggal share ke ${BAGIKAN[k]}. ${
			input.expiresAt
				? `Galerinya aktif sampai ${tanggal(lastActiveDay(input.expiresAt))}, jadi jangan lupa disimpan ya.`
				: "Jangan lupa disimpan ya."
		}`,
		"",
		// Booth #367/#375: tombol Simpan ke Google Drive di galeri klien (Rama 4 Des: klien perlu dikasih tahu).
		`Biar fotonya tetap aman setelah galerinya berakhir, klik tombol Simpan ke Google Drive di halaman galeri, nanti semua fotonya otomatis masuk ke akun Google Drive${pasangan ? " kalian" : "-nya"}.`,
		"",
		// Rama 5 Des: minta ulasan Google di pesan ini. Tanpa imbalan (kebijakan Google).
		`Oh iya ${kak}, kalau nanti sudah santai, boleh minta tolong ceritain pengalaman pakai Tetra di Google? Kalau sekalian upload satu-dua foto favorit tadi, makin membantu calon klien lain. Linknya di sini:`,
		ULASAN_GOOGLE,
	].join("\n");
}

export function composeWo(input: {
	nama: string | null;
	judul: string;
	galleryUrl: string;
}): string {
	return `Halo ${sapa(input.nama)} 👋 terima kasih sudah kerja bareng Tetra di acara ${input.judul} hari ini. Ini link galeri foto photobooth-nya, boleh diteruskan ke klien ya: ${input.galleryUrl}\n\nKalau berkenan, boleh juga kasih ulasan singkat soal kerja bareng Tetra di Google ya:\n${ULASAN_GOOGLE}`;
}

/**
 * PIC hari H (pic_wa) biasanya keluarga atau perwakilan EO/WO, jarang pemilik acara
 * (owner 14 Nov: Ibu April PIC dapat "hari bahagia kalian"). Wedding dan event dibedakan:
 * galeri diteruskan ke mempelai / yang punya acara, atau dibagikan ke peserta & tim.
 */
const TERUSKAN: Record<Kind, string> = {
	wedding: "boleh diteruskan ke kedua mempelai",
	engagement: "boleh diteruskan ke pasangan yang lamaran",
	birthday: "boleh diteruskan ke yang punya acara",
	corporate: "boleh dibagikan ke peserta & tim",
	wisuda: "boleh dibagikan ke para wisudawan",
	lain: "boleh diteruskan ke yang punya acara",
};

export function composePic(input: {
	nama: string | null;
	judul: string;
	category: string | null;
	galleryUrl: string;
}): string {
	return `Halo ${sapa(input.nama)} 👋 terima kasih sudah bantu koordinasi di acara ${input.judul} hari ini. Ini link galeri foto photobooth-nya, ${TERUSKAN[kindOf(input.category)]} ya: ${input.galleryUrl}`;
}

export type JenisPenerima = "klien" | "wo" | "pic";

export type Penerima = {
	phone: string;
	nama: string | null;
	jenis: JenisPenerima;
};

/**
 * Semua nomor yang ada, satu pesan per nomor. Nomor yang tercatat sebagai
 * WO/vendor selalu dapat teks WO (meski juga tercatat sebagai PIC).
 */
export function penerima(
	list: Array<{
		phone: string | null;
		nama: string | null;
		jenis: JenisPenerima;
	}>,
): Penerima[] {
	const norm = (p: string | null) =>
		p && isLikelyWaPhone(p) && toWaPhone(p).startsWith("628")
			? toWaPhone(p)
			: null;
	const wo = new Set(
		list
			.filter((x) => x.jenis === "wo")
			.map((x) => norm(x.phone))
			.filter(Boolean),
	);
	const out = new Map<string, Penerima>();
	for (const x of list) {
		const phone = norm(x.phone);
		if (!phone || out.has(phone)) continue;
		const jenis: JenisPenerima = wo.has(phone) ? "wo" : x.jenis;
		const nama =
			jenis === x.jenis
				? x.nama
				: (list.find((y) => y.jenis === "wo" && norm(y.phone) === phone)
						?.nama ?? x.nama);
		out.set(phone, { phone, nama, jenis });
	}
	return [...out.values()];
}

const BULAN_PENDEK = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"Mei",
	"Jun",
	"Jul",
	"Agu",
	"Sep",
	"Okt",
	"Nov",
	"Des",
];

/** Hari terakhir galeri aktif (WIB). Booth `client_expires_at` = awal hari berikutnya. */
export function lastActiveDay(expiresAt: string): string {
	return new Date(Date.parse(expiresAt) - 1 + 7 * 3600_000)
		.toISOString()
		.slice(0, 10);
}

export type ExpiryKind = "galeri_h7" | "galeri_h3" | "galeri_h0";
export const EXPIRY_KINDS: ExpiryKind[] = [
	"galeri_h7",
	"galeri_h3",
	"galeri_h0",
];

/**
 * Pengingat galeri mau habis (owner 4 Des): H-7 & H-3 mulai 10.00 WIB, hari
 * terakhir mulai 16.00 WIB (galeri tutup 00.00 malamnya). Hanya jam 10–20.
 */
export function expiryKind(
	expiresAt: string,
	nowMs: number,
): ExpiryKind | null {
	const wib = new Date(nowMs + 7 * 3600_000);
	const min = wib.getUTCHours() * 60 + wib.getUTCMinutes();
	if (min < 10 * 60 || min >= 20 * 60) return null;
	const today = wib.toISOString().slice(0, 10);
	const days = Math.round(
		(Date.parse(`${lastActiveDay(expiresAt)}T00:00:00Z`) -
			Date.parse(`${today}T00:00:00Z`)) /
			86_400_000,
	);
	if (days === 7) return "galeri_h7";
	if (days === 3) return "galeri_h3";
	return days === 0 && min >= 16 * 60 ? "galeri_h0" : null;
}

/**
 * Teks pengingat (gaya admin ngetik di HP, maks 1 emoji, tanpa doa). Terima
 * kasih + ajakan pakai Tetra lagi di H-7 dan hari terakhir (owner 4 Des).
 * `wo` = minta WO/PIC mengingatkan klien.
 */
export function composeExpiry(input: {
	wo?: boolean;
	kind: ExpiryKind;
	panggilan: string | null;
	judul: string;
	url: string;
	expiresAt: string;
}): string {
	const d = lastActiveDay(input.expiresAt);
	const tgl = `${Number(d.slice(8, 10))} ${BULAN_PENDEK[Number(d.slice(5, 7)) - 1]}`;
	const s = sapa(input.panggilan);
	const { judul, url, kind } = input;
	if (input.wo) {
		if (kind === "galeri_h7")
			return `Halo ${s}, makasih sudah kerja bareng Tetra di ${judul}. Galeri foto photobooth-nya aktif sampai ${tgl}, setelah itu dihapus. Kalau kliennya belum sempat download, boleh tolong diingetin ya, sekarang bisa juga langsung disimpan ke Google Drive dari galerinya 🙏\n${url}`;
		if (kind === "galeri_h3")
			return `${s}, galeri foto photobooth ${judul} tinggal sampai ${tgl}. Kalau kliennya belum download, boleh tolong diingetin ya.\n${url}`;
		return `${s}, galeri foto photobooth ${judul} terakhir hari ini, nanti malam jam 00.00 dihapus. Kalau kliennya belum download, boleh tolong diingetin sekarang ya 🙏\n${url}`;
	}
	if (kind === "galeri_h7")
		return `Halo ${s}, makasih ya sudah pakai Tetra di ${judul}. Mau ngingetin, galeri foto photobooth-nya aktif sampai ${tgl}, setelah itu dihapus. Simpan dulu semua fotonya ya, bisa lewat tombol Download Semua atau Simpan ke Google Drive di galerinya 🙏\n${url}\nKalau nanti ada acara lagi dan butuh photobooth, kabari Tetra lagi ya.`;
	if (kind === "galeri_h3")
		return `${s}, galeri foto photobooth ${judul} tinggal sampai ${tgl} ya. Kalau belum sempat, simpan dulu fotonya biar aman, paling gampang lewat tombol Simpan ke Google Drive di galerinya.\n${url}`;
	return `${s}, galeri foto photobooth ${judul} terakhir hari ini, nanti malam jam 00.00 dihapus. Kalau belum disimpan, sekarang aja ya biar fotonya nggak hilang, bisa Download Semua atau Simpan ke Google Drive 🙏\n${url}\nMakasih sudah bareng Tetra, ditunggu di acara berikutnya.`;
}
