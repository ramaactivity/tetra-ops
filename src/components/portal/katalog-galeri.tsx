"use client";

/**
 * Galeri katalog frame berkode (link rahasia /katalog/<token>). Bahasa visual = booking v5
 * (steps-kit, ui.tsx). Jakob: kontrol bersegmen ukuran sama dengan layar Ukuran cetak;
 * Hick: satu ajakan di lembar detail (pakai lewat WA), chip jenis acara baru muncul di dalam
 * ukuran yang punya ≥2 jenis (default Semua); Fitts: kartu = target sentuh penuh.
 */
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import "./booking/booking.css";
import { Logo } from "./booking/intro";
import { H, inputStyle, link, T } from "./booking/steps-kit";
import { B, opt, Sheet } from "./booking/ui";

type Frame = "2R" | "4R" | "polaroid";
export type KatalogItem = {
	kode: string;
	frame: Frame;
	landscape: boolean;
	tema: string | null;
	url: string;
};

const TABS: Array<[Frame, string]> = [
	["2R", "Strip 2R"],
	["4R", "4R"],
	["polaroid", "Polaroid"],
];
const RATIO = (t: KatalogItem) =>
	t.frame === "2R"
		? "1 / 3"
		: t.frame === "polaroid"
			? "3 / 4"
			: t.landscape
				? "3 / 2"
				: "2 / 3";
// Lebar minimum kolom per ukuran: strip sempit muat 3 kolom di HP, 4R/polaroid 2 kolom.
const MIN_COL: Record<Frame, number> = { "2R": 100, "4R": 150, polaroid: 140 };
// Nilai category (THEMES di template-studio) → kata yang dipakai klien.
const TEMA_LABEL: Record<string, string> = {
	Wedding: "Pernikahan",
	Engagement: "Lamaran",
	Birthday: "Ulang tahun / Sweet 17",
	Graduation: "Wisuda",
	Corporate: "Kantor & instansi",
	Aqiqah: "Aqiqah",
	Natal: "Natal",
	Umum: "Serbaguna",
};
// Sweet 17 = ulang tahun (Rama); tanda lama tetap digabung.
const temaOf = (t: KatalogItem) =>
	t.tema === "Sweet 17" ? "Birthday" : (t.tema ?? "Lainnya");
const norm = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, "");

export function KatalogGaleri({
	items,
	adminWa,
}: {
	items: KatalogItem[];
	adminWa: string | null;
}) {
	const [tab, setTab] = useState<Frame>("2R");
	const [tema, setTema] = useState("semua");
	const [q, setQ] = useState("");
	const [open, setOpen] = useState<KatalogItem | null>(null);
	const [copied, setCopied] = useState(false);
	const count = useMemo(() => {
		const c: Record<Frame, number> = { "2R": 0, "4R": 0, polaroid: 0 };
		for (const t of items) c[t.frame]++;
		return c;
	}, [items]);
	const nq = norm(q);
	const diUkuran = items.filter((t) => t.frame === tab);
	// Jenis acara di ukuran ini, terbanyak dulu.
	const temas = Object.entries(
		diUkuran.reduce<Record<string, number>>((c, t) => {
			c[temaOf(t)] = (c[temaOf(t)] ?? 0) + 1;
			return c;
		}, {}),
	).sort((a, b) => b[1] - a[1]);
	const list = nq
		? items.filter((t) => norm(t.kode).includes(nq))
		: diUkuran.filter((t) => tema === "semua" || temaOf(t) === tema);
	const minCol = nq ? 110 : MIN_COL[tab];

	const copy = async (kode: string) => {
		try {
			await navigator.clipboard.writeText(kode);
			setCopied(true);
			setTimeout(() => setCopied(false), 1600);
		} catch {}
	};

	return (
		<div className="bk" style={{ minHeight: "100dvh" }}>
			<main
				style={{
					maxWidth: 1240,
					margin: "0 auto",
					padding: "20px 16px 48px",
					display: "flex",
					flexDirection: "column",
					gap: 16,
				}}
			>
				<header style={{ display: "flex", flexDirection: "column", gap: 14 }}>
					<Logo h={22} />
					<div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
						<h1 style={{ margin: 0, ...T.judul }}>Katalog desain frame</h1>
						<p style={{ margin: 0, ...T.sub }}>
							{items.length} desain siap pakai. Ketuk desain yang kamu suka,
							lalu sebut kodenya ke admin.
						</p>
					</div>
				</header>

				<div
					style={{
						display: "grid",
						gap: 10,
						gridTemplateColumns:
							"repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
						alignItems: "center",
					}}
				>
					<fieldset
						aria-label="Ukuran cetak"
						disabled={!!nq}
						style={{
							minWidth: 0,
							margin: 0,
							border: 0,
							display: "grid",
							gridTemplateColumns: "repeat(3,minmax(0,1fr))",
							gap: 2,
							padding: 3,
							borderRadius: 999,
							background: "#E7EAE4",
							opacity: nq ? 0.5 : 1,
						}}
					>
						{TABS.map(([k, l]) => {
							const on = !nq && tab === k;
							return (
								<button
									key={k}
									type="button"
									aria-pressed={on}
									className="shrink"
									onClick={() => {
										setTab(k);
										setTema("semua");
									}}
									style={{
										height: H.chip + 4,
										border: 0,
										borderRadius: 999,
										background: on ? "#FCFCFA" : "transparent",
										boxShadow: on
											? "0 1px 2px rgb(35 45 40 / 0.08), 0 4px 12px -4px rgb(35 45 40 / 0.2)"
											: "none",
										fontSize: 14,
										fontWeight: on ? 600 : 500,
										transition: "background 150ms, box-shadow 150ms",
									}}
								>
									{l}
									<span
										style={{
											marginLeft: 6,
											fontSize: 11,
											color: "#8A9095",
											fontWeight: 500,
											fontVariantNumeric: "tabular-nums",
										}}
									>
										{count[k]}
									</span>
								</button>
							);
						})}
					</fieldset>
					<label style={{ position: "relative", display: "block" }}>
						<span className="sr-only">Cari kode desain</span>
						<Search
							size={18}
							strokeWidth={2}
							aria-hidden
							color="#8A9095"
							style={{ position: "absolute", left: 14, top: 15 }}
						/>
						<input
							className="in"
							type="search"
							inputMode="search"
							autoComplete="off"
							placeholder="Cari kode, mis. 2R-14"
							value={q}
							onChange={(e) => setQ(e.target.value)}
							style={inputStyle("#E1E4DE", {
								paddingLeft: 42,
								borderRadius: 999,
							})}
						/>
					</label>
				</div>

				{!nq && temas.length > 1 && (
					<fieldset
						aria-label="Jenis acara"
						className="noscroll"
						style={{
							minWidth: 0,
							margin: "-4px -16px 0",
							border: 0,
							padding: "2px 16px",
							display: "flex",
							gap: 8,
							overflowX: "auto",
						}}
					>
						{[["semua", diUkuran.length] as const, ...temas].map(([k, n]) => {
							const on = tema === k;
							return (
								<button
									key={k}
									type="button"
									className="shrink"
									aria-pressed={on}
									onClick={() => setTema(k)}
									style={{
										flex: "none",
										height: H.chip,
										padding: "0 14px",
										border: B,
										borderRadius: 999,
										...opt(on),
										fontSize: 14,
										fontWeight: on ? 600 : 500,
										whiteSpace: "nowrap",
										transition: "background 150ms",
									}}
								>
									{k === "semua" ? "Semua" : (TEMA_LABEL[k] ?? k)}
									<span
										style={{
											marginLeft: 6,
											fontSize: 11,
											color: "#8A9095",
											fontWeight: 500,
											fontVariantNumeric: "tabular-nums",
										}}
									>
										{n}
									</span>
								</button>
							);
						})}
					</fieldset>
				)}

				{list.length === 0 ? (
					<p style={{ margin: "24px 0", textAlign: "center", ...T.sub }}>
						Kode “{q.trim()}” tidak ada di katalog. Cek lagi penulisannya, atau
						tanya admin untuk desain custom.
					</p>
				) : (
					<ul
						aria-live="polite"
						style={{
							listStyle: "none",
							margin: 0,
							padding: 0,
							display: "grid",
							gap: "18px 12px",
							gridTemplateColumns: `repeat(auto-fill, minmax(${minCol}px, 1fr))`,
							alignItems: "end",
						}}
					>
						{list.map((t) => (
							<li
								key={t.kode}
								style={{
									gridColumn: t.landscape ? "span 2" : undefined,
									minWidth: 0,
								}}
							>
								<button
									type="button"
									className="shrink"
									onClick={() => setOpen(t)}
									aria-label={`Lihat desain ${t.kode}`}
									style={{
										width: "100%",
										border: 0,
										padding: 0,
										background: "transparent",
										display: "flex",
										flexDirection: "column",
										alignItems: "center",
										gap: 8,
										["--s" as string]: 0.97,
									}}
								>
									{/* biome-ignore lint/performance/noImgElement: pratinjau template bertanda tangan R2. */}
									<img
										src={t.url}
										alt=""
										loading="lazy"
										decoding="async"
										style={{
											width: "100%",
											aspectRatio: RATIO(t),
											objectFit: "contain",
											display: "block",
											borderRadius: 2,
											background: "#fcfcfa",
											boxShadow: "0 1px 3px rgb(20 24 20 / 0.14)",
										}}
									/>
									<span
										style={{
											...T.kecil,
											fontWeight: 600,
											fontVariantNumeric: "tabular-nums",
										}}
									>
										{t.kode}
									</span>
								</button>
							</li>
						))}
					</ul>
				)}

				<p style={{ margin: "8px 0 0", ...T.sub }}>
					Nama, tanggal, dan foto di contoh diganti sesuai acaramu. Belum ada
					yang cocok? Tim Tetra bisa buatkan desain custom.
				</p>
			</main>

			<Sheet
				id="katalog-detail"
				title={open ? `Desain ${open.kode}` : ""}
				open={!!open}
				onClose={() => setOpen(null)}
			>
				{open && (
					<>
						{/* biome-ignore lint/performance/noImgElement: pratinjau template bertanda tangan R2. */}
						<img
							src={open.url}
							alt={`Desain frame ${open.kode}`}
							style={{
								display: "block",
								margin: "0 auto",
								maxWidth: "100%",
								maxHeight: "58dvh",
								aspectRatio: RATIO(open),
								objectFit: "contain",
								borderRadius: 2,
								background: "#fcfcfa",
								boxShadow: "0 1px 3px rgb(20 24 20 / 0.14)",
							}}
						/>
						{adminWa && (
							<a
								className="press"
								href={`https://wa.me/${adminWa}?text=${encodeURIComponent(`Halo Tetra, aku mau pakai desain frame ${open.kode}.`)}`}
								target="_blank"
								rel="noopener"
								style={{
									height: H.cta,
									borderRadius: 999,
									background: "#23272B",
									color: "#F6F7F3",
									fontSize: 15,
									fontWeight: 600,
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									textDecoration: "none",
								}}
							>
								Pakai desain {open.kode}
							</a>
						)}
						<button
							type="button"
							onClick={() => copy(open.kode)}
							style={{
								...link,
								alignSelf: "center",
								minHeight: 44,
								fontSize: 14,
							}}
						>
							{copied ? "Kode tersalin" : `Salin kode ${open.kode}`}
						</button>
					</>
				)}
			</Sheet>
		</div>
	);
}
