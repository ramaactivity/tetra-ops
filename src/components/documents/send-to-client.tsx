"use client";

import {
	AlertTriangle,
	Check,
	CheckCheck,
	FileText,
	Loader2,
	Plus,
	Send,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
	useTransition,
} from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { PhoneInput } from "@/components/ui/form-fields";
import Link from "@/components/ui/intent-link";
import { RichTextarea } from "@/components/ui/rich-textarea";
import { toast } from "@/components/ui/toaster";
import { WhatsAppPreview } from "@/components/ui/whatsapp-preview";
import {
	defaultSendMessage,
	dismissAllSendApprovals,
	dismissSendApproval,
	markDeliveredManual,
	penerimaKirim,
	samakanNomorDokumen,
	sendDocumentToClient,
} from "@/lib/actions/documents";
import {
	type InfoKurang,
	kalimatTanyaInfo,
	pasangKalimatTanya,
} from "@/lib/documents/info-kurang";
import type { InfoPenerima } from "@/lib/documents/penerima";
import type { DocType } from "@/lib/documents/types";
import { formatDateID, formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DocTypeBadge } from "./document-status-badge";

/**
 * "Kirim ke klien via WA" (B1) — owner memeriksa & mengubah pesan, lalu bot WA
 * Tetra mengirim PDF-nya. Tertolak selama masih ada harga "diisi admin".
 */
export function SendToClientButton({
	documentId,
	blockedBy,
	ensureSaved,
	disabled,
	label = "Kirim ke klien via WA",
	primary = false,
}: {
	documentId: string | null;
	/** Nama item yang harganya belum diisi admin. */
	blockedBy: string[];
	/** Editor: simpan perubahan dulu, kembalikan id dokumen. */
	ensureSaved?: () => Promise<string | null>;
	disabled?: boolean;
	label?: string;
	primary?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [id, setId] = useState<string | null>(documentId);

	async function openDialog() {
		if (blockedBy.length > 0) {
			toast.error(`Isi dulu harga: ${blockedBy.join(", ")}`);
			return;
		}
		const savedId = ensureSaved ? await ensureSaved() : documentId;
		if (!savedId) return;
		setId(savedId);
		setOpen(true);
	}

	return (
		<>
			<Button
				size="sm"
				variant={primary ? "default" : "outline"}
				onClick={openDialog}
				disabled={disabled}
			>
				<Send className="size-3.5" /> {label}
			</Button>
			{id ? (
				<SendToClientDialog
					documentId={id}
					open={open}
					onOpenChange={setOpen}
				/>
			) : null}
		</>
	);
}

/**
 * Dialog kirim (pesan bisa disunting + pilih penerima). Dipakai tombol di
 * dokumen dan "Konfirmasi & kirim terima kasih" di Uang Masuk (Rama 10 Des).
 */
type KirimNanti = {
	docId: string;
	nomor: string | null;
	/** Dipanggil saat dialog ditutup; false = belum terkirim. */
	onSelesai?: (terkirim: boolean) => void;
};
let kirimNanti: KirimNanti | null = null;
const kirimSubs = new Set<() => void>();
function setKirimNanti(k: KirimNanti | null) {
	kirimNanti = k;
	for (const f of kirimSubs) f();
}

/**
 * Buka dialog kirim lewat host di layout owner. Dipakai pemanggil yang bisa
 * hilang setelah refresh (baris Uang Masuk pindah ke "Sudah diproses" begitu
 * masuk buku) — dialog yang dirender di baris itu ikut tertutup (11 Des).
 */
export function bukaDialogKirim(k: KirimNanti) {
	setKirimNanti(k);
}

export function DialogKirimHost() {
	const k = useSyncExternalStore(
		(cb) => {
			kirimSubs.add(cb);
			return () => kirimSubs.delete(cb);
		},
		() => kirimNanti,
		() => null,
	);
	const terkirim = useRef(false);
	if (!k) return null;
	return (
		<SendToClientDialog
			key={k.docId}
			documentId={k.docId}
			nomorAwal={k.nomor}
			open
			onTerkirim={() => {
				terkirim.current = true;
			}}
			onOpenChange={(o) => {
				if (o) return;
				const t = terkirim.current;
				terkirim.current = false;
				setKirimNanti(null);
				k.onSelesai?.(t);
			}}
		/>
	);
}

export function SendToClientDialog({
	documentId: id,
	open,
	onOpenChange: setOpen,
	nomorAwal,
	onTerkirim,
}: {
	documentId: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Tujuan bawaan (mis. pengirim bukti transfer); kosong = aturan dokumen. */
	nomorAwal?: string | null;
	/** Terkirim atau sudah di antrean bot (bukan gagal). */
	onTerkirim?: () => void;
}) {
	const router = useRouter();
	const [pesan, setPesan] = useState("");
	// PDF selalu terkirim; pesan teks di gelembung terpisah, boleh tidak ada.
	const [withText, setWithText] = useState(true);
	const [nomor, setNomor] = useState("");
	// Penerima (owner 25 Nov): tujuan bawaan + pilihan dari event; "" = nomor lain.
	const [info, setInfo] = useState<InfoPenerima | null>(null);
	const [pilih, setPilih] = useState<string>("");
	const [pending, start] = useTransition();
	// Chip "Tanyakan sekalian" (owner 4 Des): data yang masih kosong di dokumen; dipilih → satu kalimat tanya di akhir pesan.
	const [kurang, setKurang] = useState<InfoKurang[]>([]);
	const [tanya, setTanya] = useState<string[]>([]);
	const kalimatLama = useRef("");

	function toggleTanya(kunci: string) {
		const baru = tanya.includes(kunci)
			? tanya.filter((k) => k !== kunci)
			: [...tanya, kunci];
		const kalimat = kalimatTanyaInfo(
			kurang.filter((k) => baru.includes(k.kunci)).map((k) => k.frasa),
		);
		const lama = kalimatLama.current;
		setPesan((p) => pasangKalimatTanya(p, lama, kalimat));
		kalimatLama.current = kalimat;
		setTanya(baru);
	}

	async function muatPenerima(docId: string) {
		const i = await penerimaKirim(docId, nomorAwal);
		setInfo(i);
		setPilih(i.tujuan?.nomor ?? "");
	}

	// Dimuat ulang tiap kali dialog dibuka.
	// biome-ignore lint/correctness/useExhaustiveDependencies: muatPenerima dibuat ulang tiap render; cukup saat dibuka / dokumen ganti.
	useEffect(() => {
		if (!open) return;
		setInfo(null);
		setKurang([]);
		setTanya([]);
		kalimatLama.current = "";
		start(async () => {
			const [m] = await Promise.all([defaultSendMessage(id), muatPenerima(id)]);
			setPesan(m.pesan);
			setKurang(m.kurang);
			setTanya(m.tanya);
			kalimatLama.current = m.kalimat;
		});
	}, [open, id]);

	function kirim() {
		start(async () => {
			const res = await sendDocumentToClient(
				id,
				withText ? pesan : "",
				pilih || nomor || null,
			);
			if (!res.ok) {
				toast.error(res.error);
				return;
			}
			if (res.status === "terkirim") toast.success(res.message);
			else if (res.status === "gagal") toast.error(res.message);
			else toast.info(res.message);
			if (res.status !== "gagal") onTerkirim?.();
			setOpen(false);
			router.refresh();
		});
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			{/* Owner 4 Des ("layout 4/10, masih numpuk"): dialog lebar dua kolom — kiri tulis pesan, kanan penerima +
				    pratinjau WhatsApp. HP: satu kolom, pratinjau disembunyikan supaya tidak memanjang. */}
			<DialogContent className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto sm:max-w-5xl sm:p-6">
				<DialogHeader>
					<DialogTitle>Kirim ke klien via WA</DialogTitle>
					<DialogDescription>
						Perubahan disimpan dulu, lalu bot WA Tetra mengirim PDF versi
						terbaru ke klien.
					</DialogDescription>
				</DialogHeader>
				<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
					<div className="min-w-0 space-y-3">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<span className="text-[13px] font-semibold">
								{withText ? "Pesan" : "Isi kiriman"}
							</span>
							<div className="inline-flex h-9 items-center gap-0.5 rounded-full border border-border-subtle bg-card p-1">
								{(
									[
										[true, "PDF + pesan"],
										[false, "PDF saja"],
									] as const
								).map(([v, text]) => (
									<button
										key={text}
										type="button"
										onClick={() => setWithText(v)}
										aria-pressed={withText === v}
										className={cn(
											"inline-flex h-7 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors",
											withText === v
												? "bg-primary text-primary-foreground"
												: "text-muted-foreground hover:text-foreground",
										)}
									>
										{text}
									</button>
								))}
							</div>
						</div>
						{withText ? (
							<>
								<RichTextarea
									value={pesan}
									onChange={setPesan}
									rows={12}
									maxLength={1500}
									disabled={pending && !pesan}
								/>
								<ChipTanyakan
									kurang={kurang}
									tanya={tanya}
									onToggle={toggleTanya}
								/>
							</>
						) : (
							<p className="flex items-center gap-2 rounded-2xl bg-secondary px-3.5 py-2.5 text-[13px] text-muted-foreground">
								<FileText className="size-4 shrink-0" />
								Hanya file PDF yang dikirim, tanpa pesan teks.
							</p>
						)}
					</div>
					<div className="min-w-0 space-y-5 lg:border-l lg:border-border-subtle lg:pl-6">
						<PenerimaPicker
							info={info}
							pilih={pilih}
							onPilih={setPilih}
							nomor={nomor}
							onNomor={setNomor}
							disabled={pending}
							onSamakan={() =>
								start(async () => {
									const r = await samakanNomorDokumen(id);
									if (!r.ok) return void toast.error(r.error);
									toast.success(`Nomor diperbarui di ${r.jumlah} dokumen`);
									await muatPenerima(id);
									router.refresh();
								})
							}
						/>
						<div className="hidden space-y-2 lg:block">
							<span className="text-[13px] font-semibold">
								Tampilan di WhatsApp
							</span>
							{withText ? <WhatsAppPreview text={pesan} label={null} /> : null}
							<p className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
								<FileText className="size-3.5 shrink-0" />
								{withText
									? "Pesan dikirim dulu, lalu file PDF."
									: "Hanya file PDF yang dikirim."}
							</p>
						</div>
					</div>
				</div>
				<DialogFooter className="sm:items-center">
					<p className="mr-auto min-w-0 truncate text-[13px] text-muted-foreground">
						{tujuanTeks(info, pilih, nomor)}
					</p>
					<Button
						variant="ghost"
						onClick={() => setOpen(false)}
						disabled={pending}
					>
						Batal
					</Button>
					<Button
						onClick={kirim}
						disabled={
							pending ||
							(withText && !pesan.trim()) ||
							(!pilih && !nomor.trim())
						}
					>
						{pending ? <Loader2 className="animate-spin" /> : <Send />} Kirim
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** Chip "Tanyakan sekalian": satu per data yang belum ada di dokumen; aktif = ink black (owner 4 Des). */
export function ChipTanyakan({
	kurang,
	tanya,
	onToggle,
}: {
	kurang: InfoKurang[];
	tanya: string[];
	onToggle: (kunci: string) => void;
}) {
	if (!kurang.length) return null;
	return (
		<div className="space-y-2 pt-1">
			<p className="text-[13px]">
				<span className="font-semibold">Tanyakan sekalian</span>
				<span className="text-muted-foreground">
					{" "}
					· data ini belum ada di dokumen
				</span>
			</p>
			<div className="flex flex-wrap gap-1.5">
				{kurang.map((k) => {
					const aktif = tanya.includes(k.kunci);
					return (
						<button
							key={k.kunci}
							type="button"
							aria-pressed={aktif}
							onClick={() => onToggle(k.kunci)}
							className={cn(
								"press-sm inline-flex h-8 items-center gap-1 rounded-full border px-3 text-[13px] font-medium transition-colors",
								aktif
									? "border-primary bg-primary text-primary-foreground"
									: "border-border bg-card text-foreground hover:bg-secondary",
							)}
						>
							{aktif ? (
								<Check className="size-3.5" />
							) : (
								<Plus className="size-3.5 text-muted-foreground" />
							)}
							{k.label}
						</button>
					);
				})}
			</div>
		</div>
	);
}

/** "Dikirim ke klien <tgl>" atau tombol kecil "Tandai sudah dikirim manual". */
export function DeliveredInfo({
	documentId,
	deliveredAt,
	deliveredVia,
}: {
	documentId: string | null;
	deliveredAt: string | null | undefined;
	deliveredVia: string | null | undefined;
}) {
	const router = useRouter();
	const [pending, start] = useTransition();
	if (deliveredAt)
		return (
			<span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-emerald-700">
				<CheckCheck className="size-3.5" />
				Dikirim ke klien {formatDateID(deliveredAt)}
				{deliveredVia === "manual" ? " (manual)" : " (bot WA)"}
			</span>
		);
	if (!documentId) return null;
	return (
		<button
			type="button"
			disabled={pending}
			onClick={() =>
				start(async () => {
					const res = await markDeliveredManual(documentId);
					if (!res.ok) toast.error(res.error);
					else {
						toast.success("Ditandai sudah dikirim ke klien");
						router.refresh();
					}
				})
			}
			className="text-[11.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
		>
			{pending ? "Menyimpan…" : "Tandai sudah diterima klien"}
		</button>
	);
}

/**
 * Pasangan tombol Telegram "Kirim ke klien": Abaikan / Setujui & kirim.
 * Kirim memakai dialog yang sama (pesan bisa diubah dulu); setelah terkirim,
 * permintaan Telegram-nya ikut tertutup (closePendingSends) — tidak dobel.
 */
function ApprovalActions({
	documentId,
	blockedBy,
	ensureSaved,
	disabled,
}: {
	documentId: string;
	blockedBy: string[];
	ensureSaved?: () => Promise<string | null>;
	disabled?: boolean;
}) {
	const router = useRouter();
	const confirm = useConfirm();
	const [pending, start] = useTransition();

	async function dismiss() {
		const ok = await confirm({
			title: "Abaikan permintaan kirim?",
			description:
				"Dokumen tetap tersimpan, hanya tidak dikirim bot ke klien. Tombol di Telegram ikut tidak berlaku.",
			confirmLabel: "Abaikan",
		});
		if (!ok) return;
		start(async () => {
			await dismissSendApproval(documentId);
			toast.success("Permintaan kirim diabaikan");
			router.refresh();
		});
	}

	return (
		<div className="ml-auto flex shrink-0 items-center gap-1.5">
			<Button
				size="sm"
				variant="ghost"
				onClick={dismiss}
				disabled={pending || disabled}
			>
				Abaikan
			</Button>
			<SendToClientButton
				documentId={documentId}
				blockedBy={blockedBy}
				ensureSaved={ensureSaved}
				disabled={pending || disabled}
				label="Setujui & kirim"
				primary
			/>
		</div>
	);
}

/** Banner di halaman dokumen yang masih menunggu persetujuan owner. */
export function ApprovalBanner({
	documentId,
	fromBot,
	catatan,
	blockedBy,
	ensureSaved,
	disabled,
}: {
	documentId: string;
	fromBot: boolean;
	/** Catatan bot untuk owner (origin.catatan) — tidak dicetak di dokumen. */
	catatan?: string | null;
	blockedBy: string[];
	ensureSaved?: () => Promise<string | null>;
	disabled?: boolean;
}) {
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5">
			<span className="size-2 shrink-0 rounded-full bg-amber-500" />
			<p className="min-w-0 flex-1 basis-[240px] text-[13.5px] text-amber-950">
				<span className="font-semibold">Menunggu persetujuan</span>
				{fromBot ? " · disiapkan bot WA" : ""} — periksa isinya, lalu kirim ke
				klien.
				{catatan ? (
					<span className="mt-1 block text-[12.5px] text-amber-900/80">
						Catatan bot (tidak dicetak): {catatan}
					</span>
				) : null}
			</p>
			<ApprovalActions
				documentId={documentId}
				blockedBy={blockedBy}
				ensureSaved={ensureSaved}
				disabled={disabled}
			/>
		</div>
	);
}

export type ApprovalQueueRow = {
	id: string;
	doc_type: DocType;
	doc_number: string;
	client_name: string;
	total: number;
	blockedBy: string[];
	fromBot: boolean;
	/** "Nama · nomor (peran)" — tujuan bawaan tombol kirim. */
	tujuan?: string | null;
	peringatan?: string | null;
};

function AbaikanSemua({ ids }: { ids: string[] }) {
	const router = useRouter();
	const confirm = useConfirm();
	const [pending, start] = useTransition();

	async function run() {
		const ok = await confirm({
			title: `Abaikan ${ids.length} permintaan kirim?`,
			description:
				"Semua dokumen tetap tersimpan, hanya tidak dikirim bot ke klien. Tombol di Telegram ikut tidak berlaku.",
			confirmLabel: "Abaikan semua",
		});
		if (!ok) return;
		start(async () => {
			const res = await dismissAllSendApprovals(ids);
			toast.success(`${res.count} permintaan kirim diabaikan`);
			router.refresh();
		});
	}

	return (
		<Button
			size="sm"
			variant="ghost"
			className="ml-auto shrink-0 rounded-full text-amber-900 hover:bg-amber-100"
			onClick={run}
			disabled={pending}
		>
			{pending ? "Mengabaikan…" : "Abaikan semua"}
		</Button>
	);
}

/** Daftar Dokumen: semua yang menunggu persetujuan, paling atas. */
export function ApprovalQueue({ rows }: { rows: ApprovalQueueRow[] }) {
	if (rows.length === 0) return null;
	return (
		<section className="overflow-hidden rounded-2xl border border-amber-200 bg-card shadow-[var(--shadow-level-2)]">
			<div className="flex items-center gap-2 border-b border-amber-100 bg-amber-50 px-4 py-2.5">
				<span className="size-2 shrink-0 rounded-full bg-amber-500" />
				<h2 className="text-[14px] font-semibold text-amber-950">
					Perlu persetujuan
				</h2>
				<span className="tabular text-[13px] font-medium text-amber-800">
					{rows.length}
				</span>
				<span className="hidden truncate text-[12.5px] text-amber-800/80 sm:inline">
					· periksa, lalu kirim ke klien lewat bot WA
				</span>
				{rows.length > 1 ? <AbaikanSemua ids={rows.map((r) => r.id)} /> : null}
			</div>
			<ul className="divide-y divide-border-subtle">
				{rows.map((r) => (
					<li
						key={r.id}
						className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5"
					>
						<Link
							href={`/finance/dokumen/${r.id}`}
							className="flex min-w-0 flex-1 basis-[260px] items-center gap-2 hover:underline"
						>
							<DocTypeBadge type={r.doc_type} />
							<span className="tabular shrink-0 text-[13.5px] font-semibold">
								{r.doc_number}
							</span>
							<span className="truncate text-[13px] text-muted-foreground">
								{r.client_name || "—"}
								{r.fromBot ? " · dari bot WA" : ""}
							</span>
						</Link>
						<span className="tabular text-[13.5px] font-medium">
							{formatRupiah(r.total)}
						</span>
						<ApprovalActions documentId={r.id} blockedBy={r.blockedBy} />
						{r.tujuan || r.peringatan ? (
							<p className="w-full text-[12.5px] text-muted-foreground">
								{r.tujuan ? (
									<>
										Dikirim ke{" "}
										<span className="font-medium text-foreground">
											{r.tujuan}
										</span>
									</>
								) : null}
								{r.peringatan ? (
									<span className="ml-1 inline-flex items-center gap-1 text-amber-800">
										<AlertTriangle className="size-3.5" /> {r.peringatan} Ganti
										lewat Setujui & kirim.
									</span>
								) : null}
							</p>
						) : null}
					</li>
				))}
			</ul>
		</section>
	);
}

const fmtNomor = (n: string) => n.replace(/^62/, "0");

/** Baris tujuan di samping tombol Kirim (owner tidak salah kirim). */
function tujuanTeks(info: InfoPenerima | null, pilih: string, nomor: string) {
	if (pilih) {
		const p = info?.pilihan.find((x) => x.nomor === pilih);
		return `Ke ${p?.nama ? `${p.nama} · ` : ""}${fmtNomor(pilih)}`;
	}
	return nomor.trim() ? `Ke ${nomor.trim()}` : "Pilih nomor tujuan dulu";
}

/**
 * Kirim ke siapa — pilihan dari event (WO/EO, pemesan, klien, PIC) + pengirim
 * bukti transfer + nomor di dokumen. Bukan nomor klien → peringatan dulu.
 */
function PenerimaPicker({
	info,
	pilih,
	onPilih,
	nomor,
	onNomor,
	disabled,
	onSamakan,
}: {
	info: InfoPenerima | null;
	pilih: string;
	onPilih: (v: string) => void;
	nomor: string;
	onNomor: (v: string) => void;
	disabled: boolean;
	onSamakan: () => void;
}) {
	if (!info)
		return (
			<p className="flex items-center gap-2 text-[13px] text-muted-foreground">
				<Loader2 className="size-3.5 animate-spin" /> Memuat nomor tujuan…
			</p>
		);
	const dipilih = info.pilihan.find((p) => p.nomor === pilih) ?? null;
	const adaKlien = info.pilihan.some((p) => /Klien/.test(p.label));
	const peringatan = !pilih
		? null
		: dipilih && adaKlien && !/Klien/.test(dipilih.label)
			? `${dipilih.label} — bukan nomor klien di event. Pastikan memang dikirim ke sini.`
			: !adaKlien
				? info.peringatan
				: null;
	return (
		<div className="space-y-2">
			<span className="text-[13px] font-semibold">Kirim ke</span>
			<div className="space-y-1.5">
				{[
					...info.pilihan.map((p) => ({
						key: p.nomor,
						judul: p.nama ?? fmtNomor(p.nomor),
						sub: `${p.label}${p.nama ? ` · ${fmtNomor(p.nomor)}` : ""}`,
					})),
					{ key: "", judul: "Nomor lain", sub: "Ketik nomor WhatsApp sendiri" },
				].map((o) => {
					const aktif = pilih === o.key;
					return (
						<button
							key={o.key || "lain"}
							type="button"
							aria-pressed={aktif}
							disabled={disabled}
							onClick={() => onPilih(o.key)}
							className={cn(
								"press-sm flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors",
								aktif
									? "border-primary bg-secondary"
									: "border-border-default hover:bg-secondary",
							)}
						>
							<span className="min-w-0 flex-1">
								<span className="block truncate text-[13.5px] font-medium">
									{o.judul}
								</span>
								<span className="block truncate text-[12px] text-muted-foreground tabular">
									{o.sub}
								</span>
							</span>
							<span
								className={cn(
									"flex size-5 shrink-0 items-center justify-center rounded-full border",
									aktif
										? "border-primary bg-primary text-primary-foreground"
										: "border-border-strong",
								)}
							>
								{aktif ? <Check className="size-3" /> : null}
							</span>
						</button>
					);
				})}
			</div>
			{pilih === "" ? (
				<PhoneInput
					value={nomor}
					onChange={(e) => onNomor(e.target.value)}
					placeholder="08…"
				/>
			) : null}
			{peringatan ? (
				<p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
					<AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
					{peringatan}
				</p>
			) : null}
			{info.nomorDokumenBeda ? (
				<div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
					<span>
						Nomor di dokumen ({fmtNomor(info.nomorDokumenBeda.lama)}) beda
						dengan nomor klien di event ({fmtNomor(info.nomorDokumenBeda.baru)}
						).
					</span>
					<Button
						size="sm"
						variant="outline"
						className="rounded-full"
						disabled={disabled}
						onClick={onSamakan}
					>
						Samakan nomor dokumen
					</Button>
				</div>
			) : null}
		</div>
	);
}
