"use client";

import {
	BookPlus,
	ExternalLink,
	FileDown,
	ImagePlus,
	Images,
	LayoutTemplate,
	Maximize2,
	MoreHorizontal,
	Pencil,
	Plus,
	RefreshCw,
	Star,
	Tags,
	Trash2,
	Type,
	Wand2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FilterSearchInput } from "@/components/ui/filter-search-input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import {
	createDesignCategory,
	deleteDesignCategory,
	deleteDesignTemplate,
	gantiFotoContoh,
	masukKatalog,
	renameDesignCategory,
	setKatalogKodeLengkap,
	syncBoothTemplates,
	updateDesignTemplate,
} from "@/lib/actions/design-admin";
import { cn } from "@/lib/utils";
import { BatchFrameUploader } from "./batch-frame-uploader";
import { CategoryChips, type DesignCategory } from "./category-chips";

export type StudioTemplate = {
	id: string;
	kode: string | null;
	name: string;
	categoryIds: string[];
	frame_size: string;
	orientation: string;
	url: string | null;
	source: "manual" | "booth";
	text_mode: "native" | "baked";
	slot_count: number | null;
	is_active: boolean;
	featured: boolean;
	booth_archived: boolean;
	used: number;
};

const SIZES = [
	["semua", "Semua ukuran"],
	["4R", "4R"],
	["2R", "2R strip"],
	["polaroid", "Polaroid"],
] as const;
const STATUS = [
	["semua", "Semua"],
	["tampil", "Tampil di portal"],
	["sembunyi", "Disembunyikan"],
	["unggulan", "Unggulan"],
	["tanpa_kode", "Belum masuk katalog"],
] as const;

const chip = (on: boolean) =>
	cn(
		"inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium",
		on
			? "border-transparent bg-foreground text-background"
			: "border-border-default bg-card text-muted-foreground hover:text-foreground",
	);
const card =
	"border-border-default bg-card rounded-2xl border shadow-[var(--shadow-level-2)]";
const checker =
	"repeating-conic-gradient(#efede8 0% 25%, #fff 0% 50%) 50% / 14px 14px";

export function TemplateStudio({
	templates,
	categories,
	boothReady,
	boothAdminUrl,
	lastSynced,
	katalogLengkap,
	katalogUrl,
}: {
	templates: StudioTemplate[];
	categories: DesignCategory[];
	boothReady: boolean;
	boothAdminUrl: string | null;
	lastSynced: string | null;
	katalogLengkap: boolean;
	/** Galeri katalog untuk klien (/katalog/<token>); null = token belum diatur. */
	katalogUrl: string | null;
}) {
	const router = useRouter();
	const confirm = useConfirm();
	const [pending, start] = useTransition();
	const [q, setQ] = useState("");
	const [size, setSize] = useState<(typeof SIZES)[number][0]>("semua");
	const [status, setStatus] = useState<(typeof STATUS)[number][0]>("semua");
	const [theme, setTheme] = useState("semua");
	const [adding, setAdding] = useState(false);
	const [editing, setEditing] = useState<StudioTemplate | null>(null);
	const [kelola, setKelola] = useState(false);

	const namaKat = useMemo(
		() => new Map(categories.map((c) => [c.id, c.name])),
		[categories],
	);
	const katDari = (t: StudioTemplate) =>
		t.categoryIds
			.map((id) => namaKat.get(id))
			.filter(Boolean)
			.join(", ");
	const live = templates.filter((t) => !t.booth_archived);
	const shown = live
		.filter((t) => size === "semua" || t.frame_size === size)
		.filter((t) =>
			theme === "semua"
				? true
				: theme === "tanpa"
					? t.categoryIds.length === 0
					: t.categoryIds.includes(theme),
		)
		.filter((t) =>
			status === "tampil"
				? t.is_active
				: status === "sembunyi"
					? !t.is_active
					: status === "unggulan"
						? t.featured
						: status === "tanpa_kode"
							? !t.kode
							: true,
		)
		.filter((t) =>
			`${t.kode ?? ""} ${t.name} ${katDari(t)}`
				.toLowerCase()
				.includes(q.toLowerCase()),
		);

	const run = (
		fn: () => Promise<{ ok: boolean; error?: string; note?: string }>,
		ok?: string,
	) =>
		start(async () => {
			const r = await fn();
			if (!r.ok) return void toast.error(r.error ?? "Gagal");
			if (ok || r.note) toast.success(r.note ?? ok);
			router.refresh();
		});

	const stats = [
		["Template", live.length],
		["Tampil di portal", live.filter((t) => t.is_active).length],
		["Teks otomatis", live.filter((t) => t.text_mode === "native").length],
		["Dipilih klien", live.reduce((s, t) => s + t.used, 0)],
	] as const;

	return (
		<div className="space-y-3">
			{/* Header + aksi */}
			<section className={cn(card, "p-5")}>
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div className="min-w-0 flex-1 basis-72">
						<h1 className="type-heading text-[20px]">Template Frame</h1>
						<p className="type-secondary mt-1 max-w-2xl">
							Etalase desain yang bisa dipilih klien di dashboard-nya. Template
							dibuat di Booth Studio (overlay tanpa teks + teks otomatis), lalu
							tampil di sini untuk dikurasi.
						</p>
					</div>
					<div className="flex flex-wrap gap-2">
						<button
							type="button"
							disabled={pending || !boothReady}
							title={boothReady ? undefined : "Koneksi ke Booth belum diatur"}
							onClick={() => run(() => syncBoothTemplates())}
							className="bg-foreground text-background inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium disabled:opacity-40"
						>
							<RefreshCw
								className={cn("size-4 shrink-0", pending && "animate-spin")}
							/>
							Sinkron dari Booth
						</button>
						<button
							type="button"
							onClick={() => setAdding(true)}
							className="border-border-default hover:bg-secondary inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-[13px] font-medium"
						>
							<ImagePlus className="size-4 shrink-0" /> Tambah PNG manual
						</button>
						{boothAdminUrl && (
							<a
								href={boothAdminUrl}
								target="_blank"
								rel="noopener noreferrer"
								className="border-border-default hover:bg-secondary inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-[13px] font-medium"
							>
								<ExternalLink className="size-4 shrink-0" /> Booth Studio
							</a>
						)}
					</div>
				</div>

				<ol className="mt-4 grid gap-2 sm:grid-cols-3">
					{[
						[
							"1",
							"Buat di Booth Studio",
							"Unggah overlay PNG tanpa teks, atur teks & font di editor Booth.",
						],
						[
							"2",
							"Sinkron ke etalase",
							"Template muncul di sini. Atur kategori, unggulan, dan tampil/tidak.",
						],
						[
							"3",
							"Klien pilih, teks terisi",
							"Nama & tanggal acara otomatis masuk ke frame. Tanpa edit Photoshop.",
						],
					].map(([n, t, d]) => (
						<li key={n} className="bg-secondary/60 flex gap-3 rounded-xl p-3">
							<span className="bg-foreground text-background grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold">
								{n}
							</span>
							<div className="min-w-0">
								<p className="text-[13.5px] font-semibold">{t}</p>
								<p className="type-caption text-muted-foreground">{d}</p>
							</div>
						</li>
					))}
				</ol>
				<p className="type-caption text-muted-foreground mt-3">
					{boothReady
						? lastSynced
							? `Terakhir sinkron ${new Date(lastSynced).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}.`
							: "Belum pernah sinkron dari Booth."
						: "Koneksi ke Booth belum diatur — sementara pakai template PNG manual."}
				</p>
				<div className="border-border-subtle mt-3 flex items-center gap-3 border-t pt-3">
					<div className="min-w-0 flex-1">
						<p className="text-[13.5px] font-semibold">
							Katalog berkode sudah lengkap
						</p>
						<p className="type-caption text-muted-foreground">
							{live.filter((t) => t.kode).length} template punya kode. Nyalakan
							setelah semua file katalog masuk — baru setelah itu bot boleh
							bilang ke klien kalau kodenya tidak ada.
						</p>
					</div>
					<Switch
						checked={katalogLengkap}
						disabled={pending}
						aria-label="Katalog berkode sudah lengkap"
						onCheckedChange={() =>
							run(
								() => setKatalogKodeLengkap(!katalogLengkap),
								katalogLengkap
									? "Katalog ditandai belum lengkap"
									: "Katalog ditandai lengkap",
							)
						}
					/>
				</div>
				{katalogUrl && (
					<div className="border-border-subtle mt-3 flex flex-wrap items-center gap-3 border-t pt-3">
						<div className="min-w-0 flex-1 basis-64">
							<p className="text-[13.5px] font-semibold">
								Link galeri katalog untuk klien
							</p>
							<p className="type-caption text-muted-foreground">
								Tidak muncul di website. Kirim link atau PDF-nya ke klien kalau
								perlu. PDF selalu ikut isi katalog terbaru.
							</p>
						</div>
						<a
							href={katalogUrl}
							target="_blank"
							rel="noopener"
							className="border-border-default hover:bg-secondary inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-[13px] font-medium"
						>
							<ExternalLink className="size-4" aria-hidden />
							Buka
						</a>
						<a
							href={`${katalogUrl}/pdf`}
							target="_blank"
							rel="noopener"
							className="border-border-default hover:bg-secondary inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-[13px] font-medium"
						>
							<FileDown className="size-4" aria-hidden />
							PDF
						</a>
						<button
							type="button"
							onClick={() =>
								navigator.clipboard
									.writeText(katalogUrl)
									.then(() => toast.success("Link katalog tersalin"))
									.catch(() => toast.error("Gagal menyalin"))
							}
							className="bg-foreground text-background inline-flex h-9 items-center rounded-full px-4 text-[13px] font-medium"
						>
							Salin link
						</button>
					</div>
				)}
			</section>

			<dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{stats.map(([k, v]) => (
					<div key={k} className={cn(card, "p-4")}>
						<dt className="eyebrow text-muted-foreground">{k}</dt>
						<dd className="tabular mt-1.5 text-[22px] font-semibold leading-none">
							{v}
						</dd>
					</div>
				))}
			</dl>

			{/* Filter */}
			<div className="space-y-2">
				<div className="flex flex-wrap items-center gap-2">
					<FilterSearchInput
						value={q}
						onValueChange={setQ}
						placeholder="Cari nama, kode, atau kategori…"
						className="w-full sm:max-w-xs"
					/>
					<NativeSelect
						value={theme}
						onValueChange={(v) => setTheme(v || "semua")}
						aria-label="Kategori"
						triggerClassName="h-8 rounded-full bg-card px-3.5"
						options={[
							{ value: "semua", label: "Semua kategori" },
							...categories.map((c) => ({ value: c.id, label: c.name })),
							{ value: "tanpa", label: "Tanpa kategori" },
						]}
					/>
					<button
						type="button"
						onClick={() => setKelola(true)}
						className="border-border-default bg-card hover:bg-secondary inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium"
					>
						<Tags className="size-4" aria-hidden /> Kelola kategori
					</button>
				</div>
				<div className="hide-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
					{SIZES.map(([k, l]) => (
						<button
							key={k}
							type="button"
							aria-pressed={size === k}
							onClick={() => setSize(k)}
							className={chip(size === k)}
						>
							{l}
						</button>
					))}
					<span className="bg-border-default mx-1 w-px shrink-0" />
					{STATUS.map(([k, l]) => (
						<button
							key={k}
							type="button"
							aria-pressed={status === k}
							onClick={() => setStatus(k)}
							className={chip(status === k)}
						>
							{l}
						</button>
					))}
				</div>
			</div>

			{/* Grid */}
			{shown.length === 0 ? (
				<div
					className={cn(
						card,
						"grid place-items-center gap-2 px-6 py-14 text-center",
					)}
				>
					<span className="bg-secondary grid size-12 place-items-center rounded-full">
						<LayoutTemplate className="size-5 text-muted-foreground" />
					</span>
					<p className="type-heading">
						{live.length === 0 ? "Belum ada template" : "Tidak ada yang cocok"}
					</p>
					<p className="type-secondary max-w-sm">
						{live.length === 0
							? "Buat template di Booth Studio lalu tekan Sinkron, atau tambahkan PNG manual."
							: "Coba ubah filter atau kata kunci."}
					</p>
				</div>
			) : (
				<ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
					{shown.map((t) => (
						<li
							key={t.id}
							className={cn(
								card,
								"group flex min-w-0 flex-col overflow-hidden",
								!t.is_active && "opacity-60",
							)}
						>
							<div
								className="relative grid aspect-[3/4] place-items-center overflow-hidden p-3"
								style={{ background: checker }}
							>
								{t.url ? (
									// biome-ignore lint/performance/noImgElement: URL pratinjau eksternal/privat.
									<img
										src={t.url}
										alt={t.name}
										loading="lazy"
										className="max-h-full max-w-full rounded-md object-contain shadow-sm"
									/>
								) : (
									<LayoutTemplate className="size-6 text-muted-foreground" />
								)}
								<span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold shadow-sm">
									{t.kode ?? t.frame_size}
									{t.orientation === "landscape" ? " · L" : ""}
								</span>
								<button
									type="button"
									aria-label={
										t.featured ? "Lepas unggulan" : "Jadikan unggulan"
									}
									aria-pressed={t.featured}
									disabled={pending}
									onClick={() =>
										run(() =>
											updateDesignTemplate(t.id, { featured: !t.featured }),
										)
									}
									className={cn(
										"absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-white/90 shadow-sm",
										t.featured ? "text-amber-500" : "text-muted-foreground",
									)}
								>
									<Star
										className="size-3.5"
										fill={t.featured ? "currentColor" : "none"}
									/>
								</button>
								{t.url && (
									<a
										href={t.url}
										target="_blank"
										rel="noreferrer"
										aria-label={`Lihat ${t.name} ukuran penuh`}
										title="Lihat ukuran penuh"
										className="text-foreground absolute bottom-2 right-2 grid size-8 place-items-center rounded-full bg-white/90 shadow-sm transition-transform hover:scale-105 active:scale-95"
									>
										<Maximize2 className="size-4" />
									</a>
								)}
							</div>
							<div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
								<div className="min-w-0">
									<p className="truncate text-[13.5px] font-semibold">
										{t.name}
									</p>
									<button
										type="button"
										onClick={() => setEditing(t)}
										title="Atur kategori"
										className={cn(
											"block max-w-full truncate text-left text-[12px] underline-offset-2 hover:underline",
											t.categoryIds.length
												? "text-muted-foreground"
												: "text-amber-700",
										)}
									>
										{katDari(t) || "Tanpa kategori"}
									</button>
									{(t.slot_count || t.used) && (
										<p className="text-muted-foreground truncate text-[12px]">
											{t.slot_count ? `${t.slot_count} foto` : ""}
											{t.slot_count && t.used ? " · " : ""}
											{t.used ? `dipilih ${t.used}×` : ""}
										</p>
									)}
								</div>
								<div className="flex flex-wrap gap-1">
									<span
										className={cn(
											"inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
											t.text_mode === "native"
												? "bg-emerald-500/12 text-emerald-700"
												: "bg-secondary text-muted-foreground",
										)}
									>
										{t.text_mode === "native" ? (
											<Wand2 className="size-3 shrink-0" />
										) : (
											<Type className="size-3 shrink-0" />
										)}
										{t.text_mode === "native" ? "Teks otomatis" : "Teks di PNG"}
									</span>
									<span className="bg-secondary text-muted-foreground rounded-full px-2 py-0.5 text-[11px] font-medium">
										{t.source === "booth" ? "Booth" : "Manual"}
									</span>
								</div>
								<div className="mt-auto flex items-center justify-between gap-2 pt-1">
									<div className="flex items-center gap-2 text-[12px] font-medium">
										<Switch
											checked={t.is_active}
											disabled={pending}
											aria-label={`Tampilkan ${t.name} di portal`}
											onCheckedChange={() =>
												run(() =>
													updateDesignTemplate(t.id, {
														is_active: !t.is_active,
													}),
												)
											}
										/>
										{t.is_active ? "Tampil" : "Sembunyi"}
									</div>
									<DropdownMenu>
										<DropdownMenuTrigger
											aria-label={`Menu ${t.name}`}
											className="hover:bg-secondary text-muted-foreground grid size-8 place-items-center rounded-full"
										>
											<MoreHorizontal className="size-4" />
										</DropdownMenuTrigger>
										<DropdownMenuContent align="end">
											<DropdownMenuItem onClick={() => setEditing(t)}>
												<Pencil className="size-4" /> Ubah nama, kode & kategori
											</DropdownMenuItem>
											{!t.kode && (
												<DropdownMenuItem
													onClick={() => run(() => masukKatalog(t.id))}
												>
													<BookPlus className="size-4" /> Masukkan ke katalog
												</DropdownMenuItem>
											)}
											{t.source === "manual" && (
												<DropdownMenuItem
													onClick={() => run(() => gantiFotoContoh(t.id))}
												>
													<Images className="size-4" /> Ganti foto contoh
												</DropdownMenuItem>
											)}
											<DropdownMenuItem
												variant="destructive"
												onClick={async () => {
													const viaHide = t.source === "booth" || t.used > 0;
													if (
														await confirm({
															title: viaHide
																? `Sembunyikan ${t.name}?`
																: `Hapus ${t.name}?`,
															description: viaHide
																? "Template ini dari Booth atau pernah dipilih klien, jadi hanya disembunyikan dari portal."
																: "Template manual ini dihapus permanen beserta filenya.",
															confirmLabel: viaHide ? "Sembunyikan" : "Hapus",
															variant: "destructive",
														})
													)
														run(
															() => deleteDesignTemplate(t.id),
															viaHide ? "Disembunyikan" : "Template dihapus",
														);
												}}
											>
												<Trash2 className="size-4" />{" "}
												{t.source === "booth" || t.used > 0
													? "Sembunyikan"
													: "Hapus"}
											</DropdownMenuItem>
										</DropdownMenuContent>
									</DropdownMenu>
								</div>
							</div>
						</li>
					))}
				</ul>
			)}

			<Dialog open={adding} onOpenChange={setAdding}>
				<DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>Tambah template PNG</DialogTitle>
						<DialogDescription>
							Untuk desain dengan teks sudah di PNG. Kotak foto boleh transparan
							atau satu warna polos — warnanya dihapus otomatis.
						</DialogDescription>
					</DialogHeader>
					<BatchFrameUploader
						categories={categories}
						onDone={(close) => {
							if (close) setAdding(false);
							router.refresh();
						}}
					/>
				</DialogContent>
			</Dialog>

			<Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Ubah template</DialogTitle>
						<DialogDescription>
							{editing?.source === "booth"
								? "Template Booth: nama ikut Booth saat sinkron berikutnya. Kategori tetap tersimpan di sini."
								: "Kategori menentukan chip jenis acara di galeri katalog. Boleh lebih dari satu."}
						</DialogDescription>
					</DialogHeader>
					{editing && (
						<EditForm
							t={editing}
							categories={categories}
							pending={pending}
							onSave={(patch) =>
								run(async () => {
									const r = await updateDesignTemplate(editing.id, patch);
									if (r.ok) setEditing(null);
									return r;
								}, "Template disimpan")
							}
						/>
					)}
				</DialogContent>
			</Dialog>

			<Dialog open={kelola} onOpenChange={setKelola}>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Kelola kategori</DialogTitle>
						<DialogDescription>
							Jenis acara yang jadi chip filter di galeri katalog klien.
						</DialogDescription>
					</DialogHeader>
					<KelolaKategori
						categories={categories}
						jumlah={(id) =>
							live.filter((t) => t.categoryIds.includes(id)).length
						}
						pending={pending}
						run={run}
						confirm={confirm}
					/>
				</DialogContent>
			</Dialog>
		</div>
	);
}

function KelolaKategori({
	categories,
	jumlah,
	pending,
	run,
	confirm,
}: {
	categories: DesignCategory[];
	jumlah: (id: string) => number;
	pending: boolean;
	run: (
		fn: () => Promise<{ ok: boolean; error?: string }>,
		ok?: string,
	) => void;
	confirm: ReturnType<typeof useConfirm>;
}) {
	const [baru, setBaru] = useState("");
	const [ubah, setUbah] = useState<Record<string, string>>({});
	const input =
		"border-border-default bg-background h-9 min-w-0 flex-1 rounded-full border px-3.5 text-sm";
	return (
		<div className="space-y-3">
			<ul className="border-border-default divide-border-subtle divide-y rounded-2xl border">
				{categories.map((c) => {
					const nilai = ubah[c.id] ?? c.name;
					const berubah = nilai.trim() !== c.name && nilai.trim().length > 0;
					const n = jumlah(c.id);
					return (
						<li key={c.id} className="flex items-center gap-2 px-3 py-2">
							<input
								value={nilai}
								aria-label={`Nama kategori ${c.name}`}
								onChange={(e) =>
									setUbah((u) => ({ ...u, [c.id]: e.target.value }))
								}
								className={input}
							/>
							<span className="tabular text-muted-foreground shrink-0 whitespace-nowrap text-right text-[12px]">
								{n} frame
							</span>
							{berubah ? (
								<button
									type="button"
									disabled={pending}
									onClick={() =>
										run(
											() => renameDesignCategory(c.id, nilai),
											"Nama kategori disimpan",
										)
									}
									className="bg-foreground text-background h-8 shrink-0 rounded-full px-3 text-[12.5px] font-medium disabled:opacity-40"
								>
									Simpan
								</button>
							) : (
								<button
									type="button"
									disabled={pending}
									aria-label={`Hapus kategori ${c.name}`}
									onClick={async () => {
										if (
											await confirm({
												title: `Hapus kategori ${c.name}?`,
												description: n
													? `${n} frame dilepas dari kategori ini. Frame-nya tetap ada.`
													: "Belum ada frame di kategori ini.",
												confirmLabel: "Hapus",
												variant: "destructive",
											})
										)
											run(() => deleteDesignCategory(c.id), "Kategori dihapus");
									}}
									className="hover:bg-secondary text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full"
								>
									<Trash2 className="size-4" />
								</button>
							)}
						</li>
					);
				})}
			</ul>
			<form
				className="flex gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					if (!baru.trim()) return;
					run(async () => {
						const r = await createDesignCategory(baru);
						if (r.ok) setBaru("");
						return r;
					}, "Kategori ditambahkan");
				}}
			>
				<input
					value={baru}
					onChange={(e) => setBaru(e.target.value)}
					placeholder="Kategori baru, mis. Lamaran"
					aria-label="Nama kategori baru"
					className={input}
				/>
				<button
					type="submit"
					disabled={pending || !baru.trim()}
					className="bg-foreground text-background inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-4 text-[13px] font-medium disabled:opacity-40"
				>
					<Plus className="size-4" aria-hidden /> Tambah
				</button>
			</form>
		</div>
	);
}

function EditForm({
	t,
	categories,
	pending,
	onSave,
}: {
	t: StudioTemplate;
	categories: DesignCategory[];
	pending: boolean;
	onSave: (p: {
		name: string;
		categoryIds: string[];
		kode: string | null;
	}) => void;
}) {
	const [name, setName] = useState(t.name);
	const [kode, setKode] = useState(t.kode ?? "");
	const [category, setCategory] = useState(t.categoryIds);
	const input =
		"border-border-default bg-background h-10 w-full rounded-xl border px-3 text-sm";
	return (
		<div className="space-y-3">
			<label className="block space-y-1">
				<span className="text-[13px] font-medium">Nama</span>
				<input
					value={name}
					onChange={(e) => setName(e.target.value)}
					className={input}
				/>
			</label>
			<label className="block space-y-1">
				<span className="text-[13px] font-medium">Kode katalog</span>
				<input
					value={kode}
					onChange={(e) => setKode(e.target.value.toUpperCase())}
					placeholder={
						t.frame_size === "polaroid" ? "PL-12" : `${t.frame_size}-07`
					}
					spellCheck={false}
					className={cn(input, "tabular")}
				/>
				<span className="type-caption text-muted-foreground">
					Kode yang klien sebut ke bot. Kosongkan kalau belum ada.
				</span>
			</label>
			<div className="space-y-1.5">
				<span className="text-[13px] font-medium">Kategori</span>
				<CategoryChips
					categories={categories}
					value={category}
					onChange={setCategory}
				/>
			</div>
			<div className="flex justify-end">
				<button
					type="button"
					disabled={pending || name.trim().length < 2}
					onClick={() =>
						onSave({
							name: name.trim(),
							categoryIds: category,
							kode: kode.trim() || null,
						})
					}
					className="bg-foreground text-background h-9 rounded-full px-5 text-[13px] font-medium disabled:opacity-40"
				>
					Simpan
				</button>
			</div>
		</div>
	);
}
