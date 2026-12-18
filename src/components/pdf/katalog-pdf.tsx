/**
 * PDF katalog desain frame (dikirim bot / admin ke klien). Gaya ikut dokumen
 * Tetra: Helvetica, hitam di kertas putih, tanpa kotak warna — fotonya yang
 * berwarna. Satu bagian per ukuran; tiap kartu = gambar + kode besar, karena
 * yang klien perlukan hanya "sebut kodenya ke admin".
 */
import {
	Document,
	Image,
	Page,
	StyleSheet,
	Text,
	View,
} from "@react-pdf/renderer";
import { BRANDS } from "@/lib/documents/brand";

export type KatalogPdfItem = {
	kode: string;
	frame: "2R" | "4R" | "polaroid";
	landscape: boolean;
	/** data:image/jpeg;base64,… (react-pdf tidak membaca webp). */
	src: string;
	/** lebar/tinggi gambar asli */
	ratio: number;
};

const PAD_X = 36;
const CONTENT = 595.28 - PAD_X * 2;
const GAP = 10;
// 4R 4 kolom: desain landscape (2 kolom) pas berdua per baris, tanpa kolom bolong.
const KOLOM: Record<KatalogPdfItem["frame"], number> = {
	"2R": 6,
	"4R": 4,
	polaroid: 5,
};
/** Tinggi gambar maksimum (pt): strip 2R 226 → 3 baris per halaman A4, bukan 2. */
const MAX_H: Record<KatalogPdfItem["frame"], number> = {
	"2R": 226,
	"4R": 999,
	polaroid: 999,
};
const JUDUL: Record<KatalogPdfItem["frame"], [string, string]> = {
	"2R": ["Strip 2R", "5 × 15 cm · 2–4 foto memanjang"],
	"4R": ["4R", "10 × 15 cm · kartu foto"],
	polaroid: ["Polaroid", "7,6 × 10,2 cm · gaya kamera instan"],
};

const s = StyleSheet.create({
	page: {
		paddingTop: 34,
		paddingBottom: 44,
		paddingHorizontal: PAD_X,
		fontFamily: "Helvetica",
		color: "#111111",
		backgroundColor: "#FDFDFC",
	},
	logo: { width: 74, height: 22, objectFit: "contain" },
	title: {
		fontFamily: "Helvetica-Bold",
		fontSize: 26,
		marginTop: 18,
		letterSpacing: -0.6,
	},
	lead: { fontSize: 10.5, color: "#4A4A48", marginTop: 6, lineHeight: 1.4 },
	steps: {
		flexDirection: "row",
		marginTop: 14,
		borderTopWidth: 0.75,
		borderTopColor: "#D4D4D2",
	},
	step: { flex: 1, paddingTop: 8, paddingRight: 10 },
	stepNo: { fontFamily: "Helvetica-Bold", fontSize: 9 },
	stepTx: { fontSize: 8.5, color: "#4A4A48", marginTop: 2, lineHeight: 1.35 },
	section: { marginTop: 22 },
	secHead: {
		flexDirection: "row",
		alignItems: "baseline",
		borderTopWidth: 3,
		borderTopColor: "#111111",
		paddingTop: 6,
		marginBottom: 10,
	},
	secTitle: { fontFamily: "Helvetica-Bold", fontSize: 14 },
	secCount: { fontSize: 9, color: "#8A8A88", marginLeft: 6 },
	secNote: { fontSize: 8.5, color: "#6B6B69", marginLeft: "auto" },
	grid: { flexDirection: "row", flexWrap: "wrap" },
	kode: {
		fontFamily: "Helvetica-Bold",
		fontSize: 9,
		marginTop: 4,
		textAlign: "center",
	},
	footer: {
		position: "absolute",
		bottom: 20,
		left: PAD_X,
		right: PAD_X,
		flexDirection: "row",
		fontSize: 7.5,
		color: "#8A8A88",
	},
});

/** Posisi kartu di grid: landscape makan 2 kolom; yang tak muat di sisa baris turun. */
function tata(list: KatalogPdfItem[], cols: number) {
	let col = 0;
	return list.map((it) => {
		const span = Math.min(cols, it.landscape ? 2 : 1);
		if (col + span > cols) col = 0;
		col += span;
		const akhir = col === cols;
		if (akhir) col = 0;
		return { it, span, akhir };
	});
}

export function KatalogPdf({
	items,
	phone,
}: {
	items: KatalogPdfItem[];
	phone: string | null;
}) {
	const brand = BRANDS.tetra_photobooth;
	// 0852-1352-6630: berkelompok supaya mudah dibaca & diketik ulang.
	const wa = (phone ?? brand.whatsapp)
		.replace(/\D/g, "")
		.replace(/^62/, "0")
		.replace(/(\d{4})(?=\d)/g, "$1-");
	const groups = (["2R", "4R", "polaroid"] as const)
		.map((f) => [f, items.filter((i) => i.frame === f)] as const)
		.filter(([, list]) => list.length);
	return (
		<Document title="Katalog desain frame Tetra Photobooth" author={brand.name} pdfVersion="1.7">
			<Page size="A4" style={s.page}>
				<Image src={brand.logoBlack} style={s.logo} />
				<Text style={s.title}>Katalog desain frame</Text>
				<Text style={s.lead}>
					{items.length} desain siap pakai. Pilih yang kamu suka, lalu sebut
					kodenya ke admin. Nama, tanggal, dan warna bisa disesuaikan dengan
					acaramu.
				</Text>
				<View style={s.steps}>
					{[
						[
							"1",
							"Pilih desain",
							"Lihat contoh di bawah, sesuaikan dengan ukuran cetak paketmu.",
						],
						[
							"2",
							"Sebut kodenya",
							`Kirim kode (mis. 4R-12) ke WhatsApp admin ${wa}.`,
						],
						[
							"3",
							"Tim kami sesuaikan",
							"Teks acaramu dipasang, kamu cek dulu sebelum hari H.",
						],
					].map(([n, t, d]) => (
						<View key={n} style={s.step}>
							<Text style={s.stepNo}>
								{n}. {t}
							</Text>
							<Text style={s.stepTx}>{d}</Text>
						</View>
					))}
				</View>

				{groups.map(([frame, list]) => {
					const cols = KOLOM[frame];
					const cell = (CONTENT - GAP * (cols - 1)) / cols;
					return (
						<View key={frame} style={s.section}>
							<View style={s.secHead} wrap={false} minPresenceAhead={200}>
								<Text style={s.secTitle}>{JUDUL[frame][0]}</Text>
								<Text style={s.secCount}>{list.length} desain</Text>
								<Text style={s.secNote}>{JUDUL[frame][1]}</Text>
							</View>
							<View style={s.grid}>
								{tata(list, cols).map(({ it, span, akhir }) => {
									const w = cell * span + GAP * (span - 1);
									return (
										<View
											key={it.kode}
											wrap={false}
											style={{
												width: w,
												marginRight: akhir ? 0 : GAP,
												marginBottom: 10,
											}}
										>
											<Image
												src={it.src}
												style={{
													width: Math.min(w, MAX_H[it.frame] * it.ratio),
													height: Math.min(w / it.ratio, MAX_H[it.frame]),
													alignSelf: "center",
												}}
											/>
											<Text style={s.kode}>{it.kode}</Text>
										</View>
									);
								})}
							</View>
						</View>
					);
				})}

				<View style={s.footer} fixed>
					<Text>
						{brand.name} · WhatsApp {wa} · {brand.instagram}
					</Text>
					<Text
						style={{ marginLeft: "auto" }}
						render={({ pageNumber, totalPages }) =>
							`${pageNumber} / ${totalPages}`
						}
					/>
				</View>
			</Page>
		</Document>
	);
}
