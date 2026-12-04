/**
 * Chip "Tanyakan sekalian" di dialog kirim dokumen (owner 4 Des, Magenta Organizer: quotation dikirim apa adanya, data yang
 * belum ada ditanyakan di pesan pengantarnya). Satu chip per data yang KOSONG di dokumen; data yang sudah ada tidak muncul.
 */
export type InfoKurang = { kunci: string; label: string; frasa: string };

export function infoKurang(doc: {
	client: { attn?: string | null };
	event_info: {
		title?: string | null;
		date?: string | null;
		time?: string | null;
		venue?: string | null;
		city?: string | null;
	};
	items: { includes?: string[] | null }[];
}): InfoKurang[] {
	const e = doc.event_info ?? {};
	const kosong = (v?: string | null) => !v?.trim();
	const formatMenyusul = doc.items.some((i) =>
		(i.includes ?? []).some((x) => /^Menyusul:.*format cetak/i.test(x)),
	);
	return [
		kosong(e.title) && {
			kunci: "acara",
			label: "Nama acara",
			frasa: "nama acaranya",
		},
		// u.p. = pemesan/contact person yang chat dengan kita, bukan PIC lapangan (owner 4 Des: "nama pic dilapangan dengan
		// orang yang sedang chatan sama kita bisa berbeda") — PIC lapangan ditanya lewat form data acara.
		kosong(doc.client?.attn) && {
			kunci: "nama",
			label: "Nama Kakak (u.p.)",
			frasa: "nama Kakak",
		},
		kosong(e.date) && {
			kunci: "tanggal",
			label: "Tanggal",
			frasa: "tanggal acaranya",
		},
		kosong(e.time) && {
			kunci: "jam",
			label: "Jam acara",
			frasa: "jam acaranya",
		},
		kosong(e.venue) &&
			kosong(e.city) && {
				kunci: "lokasi",
				label: "Lokasi",
				frasa: "lokasi acaranya",
			},
		formatMenyusul && {
			kunci: "format",
			label: "Ukuran cetak",
			frasa: "ukuran cetaknya (2R, 4R, atau Polaroid)",
		},
	].filter((x): x is InfoKurang => !!x);
}

/** Satu kalimat tanya untuk chip yang dipilih (gaya admin: maks satu pertanyaan, tanpa basa-basi). */
export function kalimatTanyaInfo(frasa: string[]): string {
	if (!frasa.length) return "";
	const daftar =
		frasa.length < 2
			? frasa[0]
			: `${frasa.slice(0, -1).join(", ")} dan ${frasa.at(-1)}`;
	return `Biar datanya lengkap, boleh info ${daftar} ya kak?`;
}

/** Ganti kalimat tanya lama di pesan dengan yang baru; kalau owner sudah mengubah kalimat lama, yang baru ditambah di bawah. */
export function pasangKalimatTanya(
	pesan: string,
	lama: string,
	baru: string,
): string {
	const dasar = (
		lama && pesan.includes(lama) ? pesan.replace(lama, "") : pesan
	).trimEnd();
	return baru ? `${dasar}\n\n${baru}` : dasar;
}
