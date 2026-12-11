"use client";

import { Paperclip, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AdminFeeChips } from "@/components/finance/admin-fee-chips";
import { CatatTalanganOwner } from "@/components/finance/catat-talangan-owner";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import Link from "@/components/ui/intent-link";
import { NativeSelect } from "@/components/ui/native-select";
import { RupiahInput } from "@/components/ui/rupiah-input";
import {
	batalBayarTalangan,
	bayarTalanganOwner,
	lampirBuktiTalangan,
} from "@/lib/actions/uang-jalan";
import { formatRupiah } from "@/lib/format";
import { labelItem } from "@/lib/rekap/uang-jalan";
import type { TalanganOwnerSaldo } from "@/lib/rekap/uang-jalan-db";

type Account = { code: string; name: string; balance?: number };

/**
 * Hutang-piutang Tetra ↔ owner (uang pribadi owner untuk uang jalan crew).
 * Saldo positif = Tetra berutang ke owner → "Bayar"; negatif = owner berutang
 * ke Tetra → "Terima". Jumlah boleh sebagian (dicicil).
 */
export function TalanganOwnerCard({
	owners,
	cashAccounts,
	eventId,
	compact = false,
	projectId,
	eventName,
}: {
	owners: TalanganOwnerSaldo[];
	cashAccounts: Account[];
	/** Diisi kalau dilunasi dari halaman rekap acara (untuk jejak jurnal). */
	eventId?: string;
	/**
	 * Hanya saldo + bayar/cicil (rincian & riwayat ditampilkan di tabel
	 * halaman Hutang Owner).
	 */
	compact?: boolean;
	/**
	 * Mode halaman acara: satu baris per owner, rincian hanya acara ini, tanpa
	 * riwayat pelunasan acara lain (ada di halaman Hutang Owner).
	 */
	projectId?: string;
	/** Nama acara — dibuang dari keterangan karena sudah jelas di halamannya. */
	eventName?: string;
}) {
	if (projectId)
		return (
			<div className="divide-y divide-border-subtle rounded-xl bg-secondary/50 px-4">
				{owners.map((o) => (
					<Row
						key={o.id}
						owner={o}
						cashAccounts={cashAccounts}
						eventId={eventId}
						projectId={projectId}
						eventName={eventName}
					/>
				))}
			</div>
		);
	return (
		<div className={compact ? "space-y-3" : "grid gap-3 sm:grid-cols-2"}>
			{owners.map((o) => (
				<Row
					key={o.id}
					owner={o}
					cashAccounts={cashAccounts}
					eventId={eventId}
					compact={compact}
				/>
			))}
		</div>
	);
}

function Row({
	owner,
	cashAccounts,
	eventId,
	compact = false,
	projectId,
	eventName,
}: {
	owner: TalanganOwnerSaldo;
	cashAccounts: Account[];
	eventId?: string;
	compact?: boolean;
	projectId?: string;
	eventName?: string;
}) {
	const router = useRouter();
	const bayar = owner.saldo > 0;
	const lunas = owner.saldo === 0;
	const sisa = Math.abs(owner.saldo);
	const [open, setOpen] = useState(false);
	const verb = bayar ? `Bayar ke ${owner.name}` : `Terima dari ${owner.name}`;
	const BatalButton = BatalTalanganButton;
	const form = open ? (
		<PayForm
			owner={owner}
			cashAccounts={cashAccounts}
			eventId={eventId}
			bayar={bayar}
			sisa={sisa}
			verb={verb}
			onDone={() => {
				setOpen(false);
				router.refresh();
			}}
			onCancel={() => setOpen(false)}
		/>
	) : null;

	if (projectId) {
		// Halaman acara: yang relevan cuma rincian acara ini. Sisanya (acara
		// lain) diringkas satu baris supaya angka di kanan tetap terjelaskan.
		const ini = owner.rincian.filter((it) => it.projectId === projectId);
		const lain = owner.rincian
			.filter((it) => it.projectId !== projectId)
			.reduce((t, it) => t + it.sisa, 0);
		const ket = (label: string) =>
			eventName ? label.replace(` — ${eventName}`, "") : label;
		const satuBaris = ini.length === 1 && lain === 0;
		return (
			<div className="py-3">
				<div className="flex items-center gap-3">
					<div className="min-w-0 flex-1">
						<p className="text-[13px] font-semibold text-foreground">
							{owner.name}
							{!bayar && !lunas && (
								<span className="font-normal text-muted-foreground">
									{" "}
									· berutang ke Tetra
								</span>
							)}
						</p>
						{satuBaris && (
							<p className="text-[12.5px] text-muted-foreground">
								{ket(ini[0].label)}
							</p>
						)}
					</div>
					<span
						data-nominal
						className={`tabular shrink-0 text-[14px] font-semibold ${lunas ? "text-emerald-700" : "text-foreground"}`}
					>
						{lunas ? "Lunas" : formatRupiah(sisa)}
					</span>
					{!lunas && (
						<button
							type="button"
							aria-expanded={open}
							onClick={() => setOpen((v) => !v)}
							className="h-8 w-[76px] shrink-0 rounded-full border border-border-default bg-card text-[12.5px] font-medium text-foreground transition-[transform,background-color] duration-150 ease-out hover:bg-secondary active:scale-[0.97]"
						>
							{open ? "Tutup" : bayar ? "Bayar" : "Terima"}
						</button>
					)}
				</div>
				{!satuBaris && !lunas && (ini.length > 0 || lain > 0) && (
					<ul className="mt-1.5 space-y-0.5 pr-[88px] text-[12.5px] text-muted-foreground">
						{ini.map((it) => (
							<li
								key={`${it.label}|${it.date}|${it.amount}`}
								className="flex justify-between gap-3"
							>
								<span className="min-w-0 truncate">
									{ket(it.label)}
									{it.projectId ? (
										// Biaya acara yang dibayar owner berasal dari rekap: nominal,
										// pembayar, dan bukti transfernya diubah di Koreksi rekap.
										<Link
											href={`/operations/${it.projectId}/rekap?koreksi=1#koreksi`}
											className="ml-1.5 font-medium text-foreground underline underline-offset-2"
										>
											Ubah / bukti
										</Link>
									) : null}
								</span>
								<span className="tabular shrink-0" data-nominal>
									{formatRupiah(it.sisa)}
								</span>
							</li>
						))}
						{lain > 0 && (
							<li className="flex justify-between gap-3">
								<span>Dari acara lain</span>
								<span className="tabular shrink-0" data-nominal>
									{formatRupiah(lain)}
								</span>
							</li>
						)}
					</ul>
				)}
				{form && <div className="mt-3">{form}</div>}
			</div>
		);
	}

	return (
		<div className="space-y-2 rounded-2xl border border-border-subtle bg-card p-4">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<p className="truncate text-[14px] font-semibold text-foreground">
						{owner.name}
					</p>
					<p className="text-[12px] text-muted-foreground">
						{lunas
							? "Lunas"
							: bayar
								? `Tetra berutang ke ${owner.name}`
								: `${owner.name} berutang ke Tetra`}
					</p>
				</div>
				<span
					data-nominal
					className={`tabular shrink-0 text-[18px] font-bold ${lunas ? "text-emerald-700" : bayar ? "text-amber-700" : "text-sky-700"}`}
				>
					{formatRupiah(sisa)}
				</span>
			</div>
			{!compact && !lunas && owner.rincian.length > 0 && (
				<ul className="space-y-0.5 border-t border-border-subtle pt-2 text-[12.5px]">
					{owner.rincian.map((it) => (
						<li
							key={`${it.label}|${it.date}|${it.amount}`}
							className="flex items-center justify-between gap-3"
						>
							{it.projectId ? (
								<Link
									href={`/operations/${it.projectId}/rekap`}
									className="min-w-0 truncate text-muted-foreground hover:text-foreground"
								>
									{labelItem(it)}
								</Link>
							) : (
								<span className="min-w-0 truncate text-muted-foreground">
									{labelItem(it)}
								</span>
							)}
							<span className="flex shrink-0 items-center gap-1">
								<span className="tabular" data-nominal>
									{formatRupiah(it.sisa)}
									{it.sisa < it.amount && (
										<span className="text-muted-foreground"> sisa</span>
									)}
								</span>
								{it.batalId && <BatalButton id={it.batalId} />}
							</span>
						</li>
					))}
				</ul>
			)}
			{!compact && owner.riwayat.length > 0 && (
				<ul className="space-y-1 border-t border-border-subtle pt-2 text-[12.5px]">
					{owner.riwayat.map((r) => (
						<li key={r.id} className="flex items-start justify-between gap-2">
							<span className="min-w-0 text-muted-foreground">
								<span className="block truncate">
									{r.direction === "bayar" ? "Dibayar ke" : "Diterima dari"}{" "}
									{owner.name} ·{" "}
									{new Date(r.created_at).toLocaleDateString("id-ID")}
								</span>
								{r.note && (
									<span
										className="line-clamp-2 text-[11.5px] leading-snug"
										title={r.note}
									>
										{r.note}
									</span>
								)}
							</span>
							<span className="flex shrink-0 items-center gap-1">
								<span className="tabular" data-nominal>
									{formatRupiah(r.amount)}
								</span>
								<BatalButton id={r.id} />
							</span>
						</li>
					))}
				</ul>
			)}
			{lunas ? null : open ? (
				<div className="border-t border-border-subtle pt-3">{form}</div>
			) : (
				<button
					type="button"
					onClick={() => setOpen(true)}
					className="h-9 w-full rounded-full bg-foreground text-[13px] font-medium text-background"
				>
					{verb}
				</button>
			)}
		</div>
	);
}

/** Form bayar / terima (dicicil boleh) — dipakai kartu & baris halaman acara. */
function PayForm({
	owner,
	eventId,
	cashAccounts,
	bayar,
	sisa,
	verb,
	onDone,
	onCancel,
}: {
	owner: TalanganOwnerSaldo;
	eventId?: string;
	cashAccounts: Account[];
	bayar: boolean;
	sisa: number;
	verb: string;
	onDone: () => void;
	onCancel: () => void;
}) {
	const [pending, start] = useTransition();
	const [amount, setAmount] = useState(String(sisa));
	const [account, setAccount] = useState(
		[...cashAccounts].sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0))[0]
			?.code ?? "",
	);
	const [adminFee, setAdminFee] = useState(0);
	const [file, setFile] = useState<File | null>(null);
	const [date, setDate] = useState(
		new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10),
	);
	return (
		<div className="space-y-3">
			<label className="block space-y-1.5">
				<span className="text-[13px] font-medium">Jumlah</span>
				<div className="relative">
					<span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[13px] text-muted-foreground">
						Rp
					</span>
					<RupiahInput
						value={amount}
						onValueChange={(n) => setAmount(n > 0 ? String(Math.min(n, sisa)) : "")}
						prefixLabel={null}
						aria-label="Jumlah dibayar"
						className="h-10 rounded-xl pr-3 pl-9 text-[13px] md:text-[13px]"
					/>
				</div>
				<span className="type-caption text-muted-foreground">
					Isi sebagian kalau dicicil.
				</span>
			</label>
			<div className="space-y-1.5">
				<span className="text-[13px] font-medium">
					{bayar ? "Dari rekening" : "Masuk ke rekening"}
				</span>
				<NativeSelect
					value={account}
					onValueChange={setAccount}
					aria-label="Rekening"
					triggerClassName="h-10 w-full rounded-xl bg-background px-3 data-[size=default]:h-10"
					options={cashAccounts.map((a) => ({
						value: a.code,
						label: `${a.name}${a.balance !== undefined ? ` · ${formatRupiah(a.balance)}` : ""}`,
					}))}
				/>
			</div>
			<div className="space-y-1.5">
				<span className="text-[13px] font-medium">Tanggal</span>
				<DatePicker
					value={date}
					onValueChange={setDate}
					aria-label="Tanggal"
					className="h-10 w-full rounded-xl"
				/>
			</div>
			{bayar && (
				<div className="space-y-1.5">
					<span className="text-[13px] font-medium">Biaya admin transfer</span>
					<AdminFeeChips
						presets={[0, 1000, 2500]}
						value={adminFee}
						onChange={setAdminFee}
						ariaLabel="Biaya admin transfer"
					/>
				</div>
			)}
			<label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border-default px-3 text-[13px] text-muted-foreground hover:bg-secondary">
				<Paperclip className="size-4 shrink-0" />
				<span className="min-w-0 truncate">
					{file ? file.name : "Lampirkan bukti transfer (opsional)"}
				</span>
				<input
					type="file"
					accept="image/*,application/pdf"
					className="sr-only"
					onChange={(e) => setFile(e.target.files?.[0] ?? null)}
				/>
			</label>
			<div className="flex justify-end gap-2">
				<button
					type="button"
					onClick={onCancel}
					className="h-10 rounded-full px-4 text-[13px] font-medium hover:bg-secondary"
				>
					Batal
				</button>
				<button
					type="button"
					disabled={
						pending ||
						!account ||
						!(Number(amount) > 0) ||
						Number(amount) > sisa
					}
					onClick={() =>
						start(async () => {
							const r = await bayarTalanganOwner({
								ownerId: owner.id,
								direction: bayar ? "bayar" : "terima",
								amount: Number(amount),
								accountCode: account,
								adminFee: bayar ? adminFee : 0,
								date,
								eventId: eventId ?? null,
							});
							if (!r.ok) return void toast.error(r.error);
							// Bukti → Arsip Nota (jalur unggah yang sama dengan Catat
							// hutang / piutang), lalu ditempel ke jurnalnya.
							if (file) {
								const fd = new FormData();
								fd.set("file", file);
								fd.set("category", "Hutang-piutang owner");
								fd.set("description", `${verb} · ${r.refId}`);
								fd.set("nota_date", date);
								fd.set("amount", amount);
								fd.set("entry_ref_id", r.refId);
								const up = await fetch("/api/drive/upload/manual", {
									method: "POST",
									body: fd,
								}).catch(() => null);
								const body = (await up?.json().catch(() => null)) as {
									url?: string;
								} | null;
								if (up?.ok && body?.url)
									await lampirBuktiTalangan(r.refId, body.url);
								else
									toast.error(
										"Pembayaran tersimpan, tapi buktinya gagal diunggah — unggah lewat Arsip Nota.",
									);
							}
							toast.success(r.note ?? "Tersimpan");
							onDone();
						})
					}
					className="h-10 rounded-full bg-foreground px-5 text-[13px] font-medium text-background disabled:opacity-40"
				>
					Simpan
				</button>
			</div>
		</div>
	);
}

/**
 * Bagian "Hutang-piutang owner" lengkap (judul + tombol Catat + kartu per
 * owner) — satu komponen untuk Dashboard & Keuangan supaya keduanya sama.
 */
export function HutangPiutangOwner({
	owners,
	list,
	cashAccounts,
}: {
	owners: Array<{ id: string; name: string }>;
	list: TalanganOwnerSaldo[];
	cashAccounts: Account[];
}) {
	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0 flex-1 basis-60">
					<h3 className="type-heading">Hutang-piutang owner</h3>
					<p className="type-secondary mt-0.5">
						Uang jalan, biaya yang dibayarin owner, dan pinjaman antara Tetra &
						owner.
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Link
						href="/finance/hutang-owner"
						className="text-[12.5px] font-medium text-muted-foreground hover:text-foreground"
					>
						Riwayat & detail →
					</Link>
					<CatatTalanganOwner owners={owners} cashAccounts={cashAccounts} />
				</div>
			</div>
			{/* Yang sudah lunas tidak perlu kartu (pembatalannya tetap ada di
			    Riwayat & detail) — dulu kartu "Rp 0 · Lunas" + catatan panjang
			    memenuhi Dashboard & Keuangan. */}
			{list.some((o) => o.saldo !== 0) ? (
				<TalanganOwnerCard
					owners={list.filter((o) => o.saldo !== 0)}
					cashAccounts={cashAccounts}
				/>
			) : (
				<p className="rounded-xl bg-secondary/60 px-3 py-2.5 text-[13px] text-muted-foreground">
					Semua lunas.
				</p>
			)}
		</div>
	);
}

/** Batalkan catatan hutang-piutang owner (jurnal pembalik) — kartu & riwayat. */
export function BatalTalanganButton({ id }: { id: string }) {
	const router = useRouter();
	const confirm = useConfirm();
	const [pending, start] = useTransition();
	return (
		<button
			type="button"
			aria-label="Batalkan catatan"
			disabled={pending}
			onClick={async () => {
				if (
					!(await confirm({
						title: "Batalkan catatan ini?",
						description:
							"Jurnalnya dibalik dan saldo hutang-piutang kembali seperti sebelumnya. Data tidak dihapus.",
						confirmLabel: "Batalkan",
						variant: "destructive",
					}))
				)
					return;
				start(async () => {
					const res = await batalBayarTalangan(id);
					if (!res.ok) return void toast.error(res.error);
					toast.success(res.note ?? "Dibatalkan");
					router.refresh();
				});
			}}
			className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-secondary disabled:opacity-40"
		>
			<Undo2 className="size-3.5" />
		</button>
	);
}
