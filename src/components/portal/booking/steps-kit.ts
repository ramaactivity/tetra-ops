/** Gaya bersama layar-layar wizard (dipecah dari steps.tsx). */
import type { CSSProperties } from "react";

/**
 * Token HP v5.1 (docs/design/booking-v5-alur-hp.md, acuan Atapura Ops): hierarki dari ukuran &
 * warna, bukan ketebalan. 400 teks · 500 label · 600 judul, tidak pernah 700+. Isi HP maks 15 px.
 */
export const T = {
	judul: {
		fontSize: 22,
		lineHeight: "28px",
		fontWeight: 600,
		letterSpacing: "-0.02em",
	},
	bagian: { fontSize: 17, lineHeight: "22px", fontWeight: 600 },
	baris: { fontSize: 15, lineHeight: "20px", fontWeight: 600 },
	isi: { fontSize: 14, lineHeight: "20px", fontWeight: 400 },
	sub: { fontSize: 13, lineHeight: "18px", fontWeight: 400, color: "#5A6166" },
	kecil: { fontSize: 12, lineHeight: "16px", fontWeight: 500 },
	mini: { fontSize: 11, lineHeight: "14px", fontWeight: 600 },
} satisfies Record<string, CSSProperties>;
/** Tinggi kontrol (Fitts: area sentuh ≥44 lewat jarak). */
export const H = { cta: 48, isian: 48, chip: 36, baris: 52, ikon: 36 };
/** Tiga radius saja: pill (tombol, chip) · 20 (lembar, kartu utama) · 14 (grup, isian, petak). */
export const R = { kartu: 20, grup: 14 };

export const col = (gap: number, extra?: CSSProperties): CSSProperties => ({
	display: "flex",
	flexDirection: "column",
	gap,
	...extra,
});
export const inputStyle = (
	bc = "#E1E4DE",
	extra?: CSSProperties,
): CSSProperties => ({
	height: H.isian,
	border: `1.5px solid ${bc}`,
	borderRadius: R.grup,
	background: "#fcfcfa",
	padding: "0 14px",
	fontSize: 16,
	fontWeight: 400,
	width: "100%",
	...extra,
});
export const sub13: CSSProperties = T.sub;

/** Grup daftar ala Pengaturan iOS (Jakob): satu wadah putih, baris dipisah garis rambut — bukan kartu per pilihan. */
export const group: CSSProperties = {
	display: "flex",
	flexDirection: "column",
	border: "1.5px solid #E1E4DE",
	borderRadius: R.grup,
	background: "#FCFCFA",
	overflow: "hidden",
};
export const groupRow = (sel: boolean, first: boolean): CSSProperties => ({
	display: "flex",
	alignItems: "center",
	gap: 12,
	width: "100%",
	minHeight: H.baris,
	padding: "8px 14px",
	border: 0,
	borderTop: first ? 0 : "1px solid #E9ECE6",
	background: sel ? "#D9E8DF" : "transparent",
	textAlign: "left",
	transition: "background 150ms",
});
export const link: CSSProperties = {
	border: 0,
	background: "transparent",
	fontSize: 13,
	fontWeight: 500,
	textDecoration: "underline",
	textUnderlineOffset: 3,
};
