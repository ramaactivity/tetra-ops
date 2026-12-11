"use client";

import { Loader2, UserRoundPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import Link from "@/components/ui/intent-link";
import { toast } from "@/components/ui/toaster";
import {
	batalkanBukanKlien,
	jadikanVendor,
	pilihanVendor,
	tambahkanKontak,
	tandaiBukanKlien,
} from "@/lib/actions/kontak-usulan";
import { pilihanEventDraft } from "@/lib/actions/payment-drafts";

export type KontakUsulanView = {
	id: string;
	judul: string;
	nomor: string | null;
	namaWa: string | null;
	mengakuBooking: boolean;
	cuplikan: string | null;
	tanggal: string;
	kandidat: Array<{
		eventId: string;
		projectId: string;
		label: string;
		alasan: string;
	}>;
};

export type KontakDitolakView = {
	id: string;
	judul: string;
	nomor: string | null;
	tanggal: string;
};

/**
 * "Kontak belum terdaftar" (DR-064): orang yang chat bot dari nomor yang tidak
 * ada di event mana pun. Owner memutuskan — nomor klien, PIC cadangan, nomor
 * WO/EO (master vendor, DR-082), atau bukan klien. Tidak ada pesan WA yang terkirim dari sini.
 */
export function KontakUsulanPanel({
	rows,
	ditolak,
}: {
	rows: KontakUsulanView[];
	ditolak: KontakDitolakView[];
}) {
	if (rows.length === 0 && ditolak.length === 0) return null;
	return (
		<section className="space-y-2 rounded-[16px] border border-sky-200 bg-card p-4 shadow-[var(--shadow-level-1)]">
			<div className="flex flex-wrap items-baseline justify-between gap-2">
				<h2 className="flex items-center gap-2 text-[15px] font-semibold">
					<UserRoundPlus className="size-4 text-sky-600" aria-hidden />
					Kontak belum terdaftar
					<span className="tabular text-[13px] font-medium text-muted-foreground">
						{rows.length}
					</span>
				</h2>
				<p className="text-[12.5px] text-muted-foreground">
					Chat bot dari nomor yang tidak ada di event mana pun.
				</p>
			</div>
			{rows.length ? (
				<ul className="divide-y divide-border-subtle">
					{rows.map((r) => (
						<Baris key={r.id} r={r} />
					))}
				</ul>
			) : (
				<p className="text-[13px] text-muted-foreground">
					Tidak ada kontak baru yang perlu dicek.
				</p>
			)}
			{ditolak.length ? <Ditolak rows={ditolak} /> : null}
		</section>
	);
}

/** Ditandai bukan klien — bisa dibatalkan kalau salah pencet. */
function Ditolak({ rows }: { rows: KontakDitolakView[] }) {
	const router = useRouter();
	const [pending, start] = useTransition();
	function batal(id: string) {
		start(async () => {
			const res = await batalkanBukanKlien(id);
			if (!res.ok) return void toast.error(res.error);
			toast.success("Dikembalikan ke daftar kontak belum terdaftar");
			router.refresh();
		});
	}
	return (
		<details className="group border-t border-border-subtle pt-2">
			<summary className="cursor-pointer text-[13px] font-medium text-muted-foreground">
				Ditandai bukan klien <span className="tabular">{rows.length}</span>
			</summary>
			<ul className="mt-1 divide-y divide-border-subtle">
				{rows.map((r) => (
					<li key={r.id} className="flex items-center gap-3 py-2">
						<p className="min-w-0 flex-1 truncate text-[13px]">
							<span className="font-medium">{r.judul}</span>
							<span className="text-muted-foreground">
								{" "}
								·{" "}
								{r.nomor
									? r.nomor.replace(/^62/, "0")
									: "nomor tidak diketahui"}
								{r.tanggal ? ` · ${r.tanggal}` : ""}
							</span>
						</p>
						<Button
							size="sm"
							variant="outline"
							className="rounded-full"
							disabled={pending}
							onClick={() => batal(r.id)}
						>
							Batalkan
						</Button>
					</li>
				))}
			</ul>
		</details>
	);
}

function Baris({ r }: { r: KontakUsulanView }) {
	const router = useRouter();
	const confirm = useConfirm();
	const [pending, start] = useTransition();
	const [manual, setManual] = useState<ComboboxOption[] | null>(null);
	const [eventId, setEventId] = useState("");
	const [vendorOpsi, setVendorOpsi] = useState<ComboboxOption[] | null>(null);
	const [namaWo, setNamaWo] = useState(r.judul === "Kontak WA" ? "" : r.judul);

	function bukaWo() {
		start(async () => {
			const names = await pilihanVendor();
			setVendorOpsi(names.map((n) => ({ value: n, label: n })));
		});
	}

	function simpanWo() {
		start(async () => {
			const res = await jadikanVendor(r.id, namaWo);
			if (!res.ok) return void toast.error(res.error);
			toast.success(`Disimpan sebagai nomor ${namaWo.trim()} di daftar Vendor`);
			router.refresh();
		});
	}

	function tambah(evId: string, peran: "klien" | "pic", ganti = false) {
		start(async () => {
			const res = await tambahkanKontak(r.id, evId, peran, ganti);
			if (!res.ok && res.gantiDari) {
				const ok = await confirm({
					title: "Ganti nomor klien?",
					description: `${res.error} Ganti dengan ${r.nomor ? r.nomor.replace(/^62/, "0") : "nomor ini"}? Nomor lama dipindah ke PIC cadangan, tidak hilang.`,
					confirmLabel: "Ganti nomor klien",
				});
				if (ok) tambah(evId, peran, true);
				return;
			}
			if (!res.ok) return void toast.error(res.error);
			toast.success(
				peran === "klien"
					? "Nomor klien diperbarui — bot langsung mengenalinya"
					: "Ditambahkan sebagai PIC cadangan — bot langsung mengenalinya",
			);
			router.refresh();
		});
	}

	async function bukan() {
		const ok = await confirm({
			title: "Bukan klien?",
			description:
				"Usulan ditutup dan nomor ini tidak diusulkan lagi. Tidak ada data event yang berubah. Kalau salah, bisa dibatalkan dari daftar Ditandai bukan klien.",
			confirmLabel: "Bukan klien",
		});
		if (!ok) return;
		start(async () => {
			const res = await tandaiBukanKlien(r.id);
			if (!res.ok) return void toast.error(res.error);
			toast.success("Ditandai bukan klien");
			router.refresh();
		});
	}

	function bukaManual() {
		start(async () => {
			const rows = await pilihanEventDraft();
			setManual(
				rows.map((e) => ({
					value: e.id,
					label: e.label,
					sublabel: e.sublabel,
				})),
			);
		});
	}

	return (
		<li className="space-y-2.5 py-3">
			<div>
				<p className="text-[14.5px] font-semibold">{r.judul}</p>
				<p className="text-[12.5px] text-muted-foreground">
					{r.nomor ? r.nomor.replace(/^62/, "0") : "nomor tidak diketahui"}
					{r.namaWa ? ` · nama WA "${r.namaWa}"` : ""} · {r.tanggal}
					{r.mengakuBooking ? " · mengaku sudah booking" : ""}
				</p>
				{r.cuplikan ? (
					<p className="mt-1 border-l-2 border-border-default pl-2.5 text-[13px] text-foreground/80">
						{r.cuplikan}
					</p>
				) : null}
			</div>

			{r.kandidat.map((k) => (
				<div
					key={k.eventId}
					className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-secondary/60 px-3 py-2"
				>
					<div className="min-w-0 flex-1 basis-60">
						<Link
							href={`/operations/${k.projectId}`}
							className="text-[13.5px] font-medium hover:underline"
						>
							{k.label}
						</Link>
						<p className="text-[12px] text-muted-foreground">{k.alasan}</p>
					</div>
					<div className="flex flex-wrap gap-1.5">
						<Button
							size="lg"
							className="rounded-full"
							disabled={pending || !r.nomor}
							onClick={() => tambah(k.eventId, "klien")}
						>
							Nomor klien
						</Button>
						<Button
							size="lg"
							variant="outline"
							className="rounded-full"
							disabled={pending || !r.nomor}
							onClick={() => tambah(k.eventId, "pic")}
						>
							PIC cadangan
						</Button>
					</div>
				</div>
			))}

			{manual ? (
				<div className="flex flex-wrap items-center gap-2">
					<div className="min-w-0 flex-1 basis-64">
						<Combobox
							value={eventId}
							onValueChange={setEventId}
							options={manual}
							allowFreeText={false}
							placeholder="Cari nama klien, tanggal, atau PRJ"
							emptyMessage="Event tidak ketemu"
							wrapOptions
						/>
					</div>
					<Button
						size="lg"
						className="rounded-full"
						disabled={pending || !eventId || !r.nomor}
						onClick={() => tambah(eventId, "klien")}
					>
						Nomor klien
					</Button>
					<Button
						size="lg"
						variant="outline"
						className="rounded-full"
						disabled={pending || !eventId || !r.nomor}
						onClick={() => tambah(eventId, "pic")}
					>
						PIC cadangan
					</Button>
				</div>
			) : null}

			{vendorOpsi ? (
				<div className="flex flex-wrap items-center gap-2">
					<div className="min-w-0 flex-1 basis-64">
						<Combobox
							value={namaWo}
							onValueChange={setNamaWo}
							options={vendorOpsi}
							placeholder="Nama WO/EO — pilih atau ketik baru"
							emptyMessage="Belum ada — disimpan sebagai vendor baru"
							wrapOptions
						/>
					</div>
					<Button
						size="lg"
						className="rounded-full"
						disabled={pending || !namaWo.trim() || !r.nomor}
						onClick={simpanWo}
					>
						Simpan sebagai WO/EO
					</Button>
				</div>
			) : null}

			<div className="flex flex-wrap gap-1.5">
				{manual ? null : (
					<Button
						size="lg"
						variant="outline"
						className="rounded-full"
						disabled={pending}
						onClick={bukaManual}
					>
						{pending ? <Loader2 className="animate-spin" /> : null}
						{r.kandidat.length ? "Event lain" : "Pilih event"}
					</Button>
				)}
				{vendorOpsi ? null : (
					<Button
						size="lg"
						variant="outline"
						className="rounded-full"
						disabled={pending || !r.nomor}
						onClick={bukaWo}
					>
						Nomor WO/EO
					</Button>
				)}
				<Button
					size="lg"
					variant="ghost"
					className="rounded-full text-muted-foreground"
					disabled={pending}
					onClick={bukan}
				>
					Bukan klien
				</Button>
			</div>
		</li>
	);
}
