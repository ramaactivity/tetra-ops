"use client";

import { Car, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SingleFileUpload } from "@/components/rekap/single-file-upload";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { MoneyInput } from "@/components/ui/form-fields";
import { toast } from "@/components/ui/toaster";
import { saveEventTransport } from "@/lib/actions/event-transport";
import type { TitipanMobil } from "@/lib/events/titipan-sewa";
import { encodePaidFromAccount, paidFromAccountId } from "@/lib/finance/emoney";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

type Mode = "rental" | "online" | null;

/** Nilai "Dibayar oleh" untuk sewa yang dipotong dari saldo titipan. */
const TITIPAN = "titipan";

const MODES: Array<{ value: Mode; label: string }> = [
	{ value: null, label: "Belum diatur" },
	{ value: "rental", label: "Sewa mobil" },
	{ value: "online", label: "Online (Gocar/Grab)" },
];

/**
 * Transport event — diisi owner di bawah Crew Incharge. Sewa mobil = dibayar
 * owner: rekap crew ikut terisi otomatis, crew tidak perlu mengisi lagi.
 */
export function EventTransportPlan({
	eventId,
	projectId,
	initial,
	vehicles,
	titipan = [],
	rekening = [],
	owners = [],
	lastPrices = [],
	locked = false,
	sameDay = [],
	dariRekap = null,
}: {
	eventId: string;
	projectId: string;
	initial: {
		mode: Mode;
		vehicle: string | null;
		rentalCost: number | null;
		notaUrl: string | null;
		/** Owner pembayar sewa (users.id) — jadi hutang ke owner itu. */
		paidByOwnerId?: string | null;
		/** Sewa dipotong dari saldo titipan di pemilik mobil. */
		paidFromTitipan?: boolean;
		/** Sewa dibayar langsung dari rekening bank Tetra (bank_accounts.id). */
		paidFromAccountId?: string | null;
		/** Grup berbagi mobil (events.transport_share_group). */
		shareGroup?: string | null;
	};
	vehicles: string[];
	/** Mobil yang punya saldo titipan Tetra (mis. talangan servis). */
	titipan?: TitipanMobil[];
	/** Rekening bank Tetra aktif — pilihan "dibayar langsung dari rekening". */
	rekening?: Array<{ id: string; name: string }>;
	/** Owner aktif — pilihan "Dibayar oleh". */
	owners?: Array<{ id: string; name: string }>;
	/** Harga sewa acara-acara sebelumnya, terbaru dulu — dasar saran harga. */
	lastPrices?: Array<{ vehicle: string | null; cost: number }>;
	/** Event sudah di-settle — tampil saja. */
	locked?: boolean;
	/**
	 * Transport yang diisi crew di rekap (online / sewa sendiri): cara,
	 * ongkos, pembayar, bukti. Diabaikan kalau owner mengatur sewa mobil
	 * (sewa owner menimpa isian rekap).
	 */
	dariRekap?: {
		method: "online" | "rental";
		cost: number;
		payer: string;
		bukti: Array<{ label: string; url: string | null }>;
	} | null;
	/** Event lain di hari yang sama — pilihan "mobil ini juga dipakai di". */
	sameDay?: Array<{
		id: string;
		name: string;
		time: string | null;
		group: string | null;
		cost: number | null;
	}>;
}) {
	const router = useRouter();
	const [pending, startTransition] = useTransition();
	const [mode, setMode] = useState<Mode>(initial.mode);
	// Sudah diatur → cukup ringkasan satu baris; form dibuka lewat "Ubah".
	const [editing, setEditing] = useState(false);
	const [vehicle, setVehicle] = useState(initial.vehicle ?? "");
	// Berbagi mobil: harga di form = TOTAL sewa; tiap event menyimpan bagiannya.
	const sharedInit = sameDay.filter(
		(e) => initial.shareGroup && e.group === initial.shareGroup,
	);
	const totalInit =
		(initial.rentalCost ?? 0) +
		sharedInit.reduce((a, e) => a + (e.cost ?? 0), 0);
	const [cost, setCost] = useState(totalInit);
	const [shareIds, setShareIds] = useState<string[]>(
		sharedInit.map((e) => e.id),
	);
	const sameShare = (a: string[], b: string[]) =>
		a.length === b.length && a.every((x) => b.includes(x));
	const toggleShare = (id: string) =>
		setShareIds((xs) =>
			xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id],
		);
	const perEvent = Math.ceil(cost / (shareIds.length + 1));
	const [nota, setNota] = useState<string | null>(initial.notaUrl);
	// Nilai pilihan: TITIPAN | "acct:<rekening>" | users.id owner.
	const paidInit = initial.paidFromTitipan
		? TITIPAN
		: initial.paidFromAccountId
			? encodePaidFromAccount(initial.paidFromAccountId)
			: (initial.paidByOwnerId ?? null);
	const [paidByRaw, setPaidBy] = useState<string | null>(paidInit);
	const titipanMobil = titipan.find(
		(t) => t.vehicle.toLowerCase() === vehicle.trim().toLowerCase(),
	);
	// Ganti ke mobil tanpa titipan → pilihan titipan gugur.
	const paidBy = paidByRaw === TITIPAN && !titipanMobil ? null : paidByRaw;
	const pakaiTitipan = paidBy === TITIPAN && titipanMobil !== undefined;
	const sisaTitipan = titipanMobil ? titipanMobil.saldo - cost : 0;
	const rekeningId = paidFromAccountId(paidBy);
	const ownerName = (id: string | null | undefined) =>
		owners.find((o) => o.id === id)?.name;
	// Isian crew dipakai kalau owner memilih online atau belum mengatur.
	const crew = initial.mode === "rental" ? null : dariRekap;
	const rekeningName = (id: string | null | undefined) =>
		rekening.find((r) => r.id === id)?.name;
	const rekeningInit = rekeningName(initial.paidFromAccountId);
	// Saran harga: harga terakhir mobil yang sama, kalau belum pernah →
	// harga sewa terakhir apa pun. Tetap bisa diubah.
	const saranHarga = (v: string) =>
		lastPrices.find((p) => p.vehicle?.toLowerCase() === v.trim().toLowerCase())
			?.cost ?? lastPrices[0]?.cost;
	const saran = vehicle.trim() ? saranHarga(vehicle) : lastPrices[0]?.cost;
	function pickVehicle(v: string) {
		setVehicle(v);
		// Isi otomatis hanya kalau harga belum diketik / masih saran sebelumnya.
		const s = saranHarga(v);
		if (s && (cost === 0 || cost === saranHarga(vehicle))) setCost(s);
	}

	const dirty =
		mode !== initial.mode ||
		(mode === "rental" &&
			(vehicle !== (initial.vehicle ?? "") ||
				cost !== totalInit ||
				!sameShare(
					shareIds,
					sharedInit.map((e) => e.id),
				) ||
				nota !== initial.notaUrl ||
				paidBy !== paidInit));

	function save(next: Mode = mode) {
		startTransition(async () => {
			const res = await saveEventTransport({
				event_id: eventId,
				project_id: projectId,
				mode: next,
				vehicle,
				rental_cost: cost > 0 ? cost : null,
				nota_url: nota,
				paid_by_owner_id: pakaiTitipan || rekeningId ? null : paidBy,
				paid_from_titipan: pakaiTitipan,
				paid_from_account_id: rekeningId,
				// Dibayar owner = selalu jadi hutang Tetra ke owner itu (owner
				// 15 Nov: pilihan "diganti langsung saat settle" bikin bingung).
				reimburse_account: null,
				share_event_ids: next === "rental" ? shareIds : [],
			});
			if (!res.ok) {
				toast.error(res.error);
				return;
			}
			toast.success("Transport disimpan — rekap crew ikut menyesuaikan.");
			setEditing(false);
			router.refresh();
		});
	}

	function pickMode(next: Mode) {
		setMode(next);
		// Online / belum diatur tidak punya isian lanjutan → langsung simpan.
		if (next !== "rental" && next !== initial.mode) save(next);
	}

	if (locked) {
		return (
			<div className="mt-3 flex items-center gap-2 text-[12px] text-muted-foreground">
				<Car className="size-4" aria-hidden />
				{initial.mode === "rental"
					? `Sewa ${initial.vehicle ?? "mobil"}`
					: (initial.mode ?? crew?.method) === "online"
						? "Transport online"
						: crew
							? "Sewa mobil (diisi crew)"
							: "Transport belum diatur"}
				{crew && crew.cost > 0 ? (
					<span>
						·{" "}
						<span className="tabular" data-nominal>
							{formatRupiah(crew.cost)}
						</span>{" "}
						· {crew.payer}
					</span>
				) : null}
				{initial.mode === "rental" && initial.rentalCost ? (
					<span className="tabular">· {formatRupiah(initial.rentalCost)}</span>
				) : null}
				{initial.mode === "rental" && initial.paidFromTitipan ? (
					<span>· dipotong dari saldo titipan</span>
				) : initial.mode === "rental" && rekeningInit ? (
					<span>· dibayar dari rekening {rekeningInit}</span>
				) : initial.mode === "rental" && ownerName(initial.paidByOwnerId) ? (
					<span>· dibayar {ownerName(initial.paidByOwnerId)}</span>
				) : null}
			</div>
		);
	}

	function tutup() {
		setMode(initial.mode);
		setVehicle(initial.vehicle ?? "");
		setCost(totalInit);
		setShareIds(sharedInit.map((e) => e.id));
		setNota(initial.notaUrl);
		setPaidBy(paidInit);
		setEditing(false);
	}

	if (!editing && (initial.mode !== null || crew)) {
		const meta =
			initial.mode === "rental"
				? [
						initial.rentalCost ? null : "harga belum diisi",
						sharedInit.length
							? `bagian dari ${formatRupiah(totalInit)}, dibagi bareng ${sharedInit.map((e) => e.name).join(", ")}`
							: null,
						initial.paidFromTitipan
							? "dipotong dari saldo titipan"
							: rekeningInit
								? `dibayar dari rekening ${rekeningInit}`
								: ownerName(initial.paidByOwnerId)
									? `dibayar ${ownerName(initial.paidByOwnerId)}`
									: "pembayar belum dipilih",
						initial.notaUrl ? "ada nota" : null,
					]
						.filter(Boolean)
						.join(" · ")
				: !crew || crew.cost <= 0
					? "Crew belum isi ongkos & buktinya di rekap"
					: [
							crew.payer,
							initial.mode === null ? "diisi crew di rekap" : null,
							crew.bukti.some((b) => !b.url) ? "bukti belum lengkap" : null,
						]
							.filter(Boolean)
							.join(" · ");
		return (
			<div className="mt-3 flex items-center gap-3 rounded-2xl border border-border-default px-3 py-2.5">
				<Car className="size-4 shrink-0 text-muted-foreground" aria-hidden />
				<div className="min-w-0 flex-1">
					<p className="text-[13px] font-medium text-foreground">
						{initial.mode === "rental"
							? `Sewa ${initial.vehicle ?? "mobil"}`
							: (initial.mode ?? crew?.method) === "online"
								? "Transport online (Gocar/Grab)"
								: "Sewa mobil (diisi crew)"}
						{(initial.mode === "rental" ? initial.rentalCost : crew?.cost) ? (
							<span
								className="tabular whitespace-nowrap font-normal"
								data-nominal
							>
								{" "}
								·{" "}
								{formatRupiah(
									(initial.mode === "rental"
										? initial.rentalCost
										: crew?.cost) ?? 0,
								)}
							</span>
						) : null}
					</p>
					<p className="text-[12px] text-muted-foreground">
						{meta}
						{crew && crew.cost > 0
							? crew.bukti
									.filter((b) => b.url)
									.map((b) => (
										<span key={b.label}>
											{" · "}
											<a
												href={b.url as string}
												target="_blank"
												rel="noopener noreferrer"
												className="text-link hover:underline"
											>
												{b.label}
											</a>
										</span>
									))
							: null}
					</p>
				</div>
				<button
					type="button"
					onClick={() => setEditing(true)}
					className="h-8 shrink-0 rounded-full border border-border-default bg-card px-3 text-[12.5px] font-medium text-foreground transition-[transform,background-color] duration-150 ease-out hover:bg-secondary active:scale-[0.97]"
				>
					Ubah
				</button>
			</div>
		);
	}

	return (
		<div className="mt-3 space-y-3 rounded-2xl border border-border-default p-3">
			<div className="flex items-center justify-between gap-2">
				<p className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
					<Car className="size-4 text-muted-foreground" aria-hidden />
					Transport
				</p>
				{(initial.mode !== null || crew) && (
					<button
						type="button"
						onClick={tutup}
						className="text-[12px] font-medium text-muted-foreground hover:text-foreground"
					>
						Tutup
					</button>
				)}
			</div>
			<div className="flex flex-wrap gap-1.5">
				{MODES.map((m) => (
					<button
						key={m.label}
						type="button"
						disabled={pending}
						onClick={() => pickMode(m.value)}
						className={cn(
							"h-8 rounded-full border px-3 text-[13px] font-medium transition-colors",
							mode === m.value
								? "border-[#059669] bg-[#059669] text-white"
								: "border-border-default bg-card text-muted-foreground hover:text-foreground",
						)}
					>
						{m.label}
					</button>
				))}
			</div>

			{mode === "online" && (
				<p className="text-[12px] leading-snug text-muted-foreground">
					Crew mengisi ongkos gocar/grab & buktinya sendiri di rekap. Top-up
					saldo GoPay/OVO dari owner ke crew dicatat sebagai{" "}
					<a
						href={`/operations/${projectId}/rekap`}
						className="font-medium text-foreground underline underline-offset-2"
					>
						uang jalan
					</a>{" "}
					(Catat uang jalan → Transfer / top-up → pilih owner pemberi); crew
					memilih &ldquo;💵 Uang jalan dari owner&rdquo; di ongkosnya.
				</p>
			)}

			{mode === "rental" && (
				<div className="space-y-2.5">
					<div className="space-y-1">
						<span className="block text-[12px] font-medium text-muted-foreground">
							Mobil
						</span>
						<Combobox
							value={vehicle}
							onValueChange={pickVehicle}
							options={vehicles.map((v) => ({ value: v, label: v }))}
							placeholder="Pilih atau ketik mobil baru"
						/>
					</div>
					<div className="space-y-1">
						<span className="block text-[12px] font-medium text-muted-foreground">
							{shareIds.length ? "Harga sewa total" : "Harga sewa"}{" "}
							<span className="font-normal">(boleh diisi nanti)</span>
						</span>
						<MoneyInput value={cost} onValueChange={setCost} />
						{shareIds.length > 0 && cost > 0 ? (
							<p className="text-[11.5px] text-muted-foreground">
								Dibagi rata ke {shareIds.length + 1} event —{" "}
								<span className="tabular" data-nominal>
									± {formatRupiah(perEvent)}
								</span>{" "}
								per event.
							</p>
						) : null}
						{saran && saran !== cost ? (
							<button
								type="button"
								onClick={() => setCost(saran)}
								className="rounded-full border border-border-default bg-card px-2.5 py-0.5 text-[11.5px] font-medium text-muted-foreground hover:text-foreground"
							>
								Harga terakhir{" "}
								<span className="tabular" data-nominal>
									{formatRupiah(saran)}
								</span>
							</button>
						) : null}
					</div>
					{sameDay.length > 0 && (
						<div className="space-y-1">
							<span className="block text-[12px] font-medium text-muted-foreground">
								Mobil ini juga dipakai di
							</span>
							<div className="flex flex-wrap gap-1.5">
								{sameDay.map((e) => {
									const lain =
										e.group !== null &&
										e.group !== (initial.shareGroup ?? null);
									const on = shareIds.includes(e.id);
									return (
										<button
											key={e.id}
											type="button"
											aria-pressed={on}
											disabled={lain}
											title={lain ? "Sudah berbagi mobil lain" : undefined}
											onClick={() => toggleShare(e.id)}
											className={cn(
												"h-8 max-w-full truncate rounded-full border px-3 text-[13px] font-medium transition-colors disabled:opacity-50",
												on
													? "border-[#059669] bg-[#059669] text-white"
													: "border-border-default bg-card text-muted-foreground hover:text-foreground",
											)}
										>
											{e.name}
											{e.time ? ` · ${e.time}` : ""}
										</button>
									);
								})}
							</div>
						</div>
					)}
					<SingleFileUpload
						projectId={projectId}
						kind="nota"
						seq="transport"
						label="Nota sewa (opsional)"
						value={nota}
						onChange={setNota}
					/>
					{(owners.length > 0 || rekening.length > 0 || titipanMobil) && (
						<div className="space-y-1">
							<span className="block text-[12px] font-medium text-muted-foreground">
								Dibayar oleh
							</span>
							<div className="flex flex-wrap gap-1.5">
								{titipanMobil ? (
									<button
										type="button"
										aria-pressed={pakaiTitipan}
										onClick={() => setPaidBy(pakaiTitipan ? null : TITIPAN)}
										className={cn(
											"h-8 rounded-full border px-3 text-[13px] font-medium transition-colors",
											pakaiTitipan
												? "border-[#059669] bg-[#059669] text-white"
												: "border-border-default bg-card text-muted-foreground hover:text-foreground",
										)}
									>
										Saldo titipan{" "}
										<span className="tabular" data-nominal>
											{formatRupiah(titipanMobil.saldo)}
										</span>
									</button>
								) : null}
								{rekening.map((r) => {
									const v = encodePaidFromAccount(r.id);
									return (
										<button
											key={r.id}
											type="button"
											aria-pressed={paidBy === v}
											onClick={() => setPaidBy(paidBy === v ? null : v)}
											className={cn(
												"h-8 rounded-full border px-3 text-[13px] font-medium transition-colors",
												paidBy === v
													? "border-[#059669] bg-[#059669] text-white"
													: "border-border-default bg-card text-muted-foreground hover:text-foreground",
											)}
										>
											Rekening {r.name}
										</button>
									);
								})}
								{owners.map((o) => (
									<button
										key={o.id}
										type="button"
										aria-pressed={paidBy === o.id}
										onClick={() => setPaidBy(paidBy === o.id ? null : o.id)}
										className={cn(
											"h-8 rounded-full border px-3 text-[13px] font-medium transition-colors",
											paidBy === o.id
												? "border-[#059669] bg-[#059669] text-white"
												: "border-border-default bg-card text-muted-foreground hover:text-foreground",
										)}
									>
										{o.name}
									</button>
								))}
							</div>
						</div>
					)}
					<p
						className={cn(
							"text-[11.5px] leading-snug",
							pakaiTitipan && sisaTitipan < 0
								? "text-destructive"
								: "text-muted-foreground",
						)}
					>
						{pakaiTitipan && titipanMobil ? (
							sisaTitipan < 0 ? (
								<>
									Saldo titipan {titipanMobil.vehicle} cuma{" "}
									<span className="tabular" data-nominal>
										{formatRupiah(titipanMobil.saldo)}
									</span>{" "}
									— kurang untuk sewa ini. Pilih owner yang bayar.
								</>
							) : cost > 0 && sisaTitipan > 0 && sisaTitipan < cost ? (
								<>
									Sewa terakhir dari titipan: sisa{" "}
									<span className="tabular" data-nominal>
										{formatRupiah(sisaTitipan)}
									</span>{" "}
									dianggap lunas saat event ini di-settle. Tidak ada hutang ke
									owner.
								</>
							) : (
								<>
									Tidak dibayar tunai — dipotong dari uang Tetra yang dititip di{" "}
									{titipanMobil.vehicle}. Sisa setelah sewa ini{" "}
									<span className="tabular" data-nominal>
										{formatRupiah(Math.max(0, sisaTitipan))}
									</span>
									. Tidak ada hutang ke owner.
								</>
							)
						) : rekeningId ? (
							`Dibayar langsung dari rekening ${rekeningName(rekeningId) ?? "Tetra"} — saldonya berkurang saat event di-settle. Tidak ada hutang ke owner.`
						) : !paidBy ? (
							"Belum dipilih — tidak tercatat di buku. Pilih rekening Tetra kalau dibayar langsung dari rekening, atau owner yang bayar supaya jadi hutang ke owner itu."
						) : (
							`${ownerName(paidBy)} bayar dulu ke pemilik mobil — jadi hutang Tetra ke ${ownerName(paidBy)}, langsung muncul di kartu Hutang-piutang owner & bisa dilunasi kapan saja.`
						)}{" "}
						Rekap crew otomatis terisi &ldquo;Sewa mobil&rdquo; — crew cukup isi
						bensin, tol & parkir.
					</p>
				</div>
			)}

			{dirty && mode === "rental" && (
				<Button
					type="button"
					size="sm"
					onClick={() => save()}
					disabled={
						pending || !vehicle.trim() || (pakaiTitipan && sisaTitipan < 0)
					}
					className="w-full gap-2"
				>
					{pending ? <Loader2 className="size-4 animate-spin" /> : null}
					Simpan transport
				</Button>
			)}
		</div>
	);
}
