/** Gaya bersama layar-layar wizard (dipecah dari steps.tsx). */
import type { CSSProperties } from "react";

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
	height: 54,
	border: `1.5px solid ${bc}`,
	borderRadius: 999,
	background: "#fcfcfa",
	padding: "0 18px",
	fontSize: 17,
	fontWeight: 500,
	width: "100%",
	...extra,
});
export const sub13: CSSProperties = {
	fontSize: 13,
	lineHeight: 1.4,
	color: "#3D4347",
};
export const link: CSSProperties = {
	border: 0,
	background: "transparent",
	fontSize: 13,
	fontWeight: 600,
	textDecoration: "underline",
};
