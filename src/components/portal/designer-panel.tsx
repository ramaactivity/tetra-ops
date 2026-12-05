"use client";

import { FileText, Loader2, Play, Plus, Send, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toaster";
import {
	addDesignVersion,
	addReferensi,
	adminCommentDesign,
	hapusReferensi,
	requestReferensiUpload,
	requestVersionUpload,
	startDesignWork,
} from "@/lib/actions/design-admin";
import { compressImage } from "@/lib/crew/image-compression";
import {
	checkDesignFile,
	FRAME_SIZES,
	type FrameSize,
} from "@/lib/portal/design";
import type { DesignRequestView } from "@/lib/portal/design-server";

/** Baca ukuran + cek ada piksel transparan (alpha < 128) di browser. */
async function inspectPng(
	file: File,
): Promise<{ width: number; height: number; transparent: boolean }> {
	const bmp = await createImageBitmap(file);
	const scale = Math.min(1, 400 / Math.max(bmp.width, bmp.height));
	const c = document.createElement("canvas");
	c.width = Math.max(1, Math.round(bmp.width * scale));
	c.height = Math.max(1, Math.round(bmp.height * scale));
	const ctx = c.getContext("2d");
	if (!ctx) return { width: bmp.width, height: bmp.height, transparent: false };
	ctx.drawImage(bmp, 0, 0, c.width, c.height);
	const px = ctx.getImageData(0, 0, c.width, c.height).data;
	let clear = 0;
	for (let i = 3; i < px.length; i += 4) if (px[i] < 128) clear++;
	// Minimal ±1% area transparan dianggap ada kotak foto.
	return {
		width: bmp.width,
		height: bmp.height,
		transparent: clear > (px.length / 4) * 0.01,
	};
}

/** Panel designer per permintaan: upload versi, komentar, mulai kerjakan. */
export function DesignerPanel({ r }: { r: DesignRequestView }) {
	const router = useRouter();
	const [pending, start] = useTransition();
	const [frame, setFrame] = useState<FrameSize>((r.size as FrameSize) ?? "4R");
	const [note, setNote] = useState("");
	const [file, setFile] = useState<File | null>(null);
	const [warn, setWarn] = useState<string | null>(null);
	const [comment, setComment] = useState("");
	const [busy, setBusy] = useState(false);

	async function pick(f: File | null) {
		setFile(f);
		setWarn(null);
		if (!f) return;
		if (f.type !== "image/png") return setWarn("File harus PNG.");
		const info = await inspectPng(f);
		const check = checkDesignFile(frame, info.width, info.height);
		if (!check.ok) return setWarn(check.error);
		if (!info.transparent)
			setWarn(
				"Tidak ada area transparan. Boleh diunggah (Booth bisa memakai kotak foto warna polos/chroma key), tapi pastikan memang disengaja.",
			);
	}

	async function upload() {
		if (!file) return;
		setBusy(true);
		try {
			const info = await inspectPng(file);
			const check = checkDesignFile(frame, info.width, info.height);
			if (!check.ok) throw new Error(check.error);
			const up = await requestVersionUpload(r.id, file.size);
			if (!up.ok) throw new Error(up.error);
			const put = await fetch(up.uploadUrl, {
				method: "PUT",
				body: file,
				headers: { "content-type": "image/png" },
			});
			if (!put.ok) throw new Error("Upload gagal. Coba lagi.");
			const res = await addDesignVersion(r.id, {
				path: up.path,
				frameSize: frame,
				note,
				hasTransparency: info.transparent,
			});
			if (!res.ok) throw new Error(res.error);
			toast.success("Versi baru terkirim · klien dikabari lewat WA");
			setFile(null);
			setNote("");
			router.refresh();
		} catch (e) {
			toast.error(e instanceof Error ? e.message : "Gagal mengunggah");
		}
		setBusy(false);
	}

	return (
		<div className="space-y-3">
			{r.stage === "brief" && (
				<Button
					variant="outline"
					size="sm"
					disabled={pending}
					onClick={() =>
						start(async () => {
							const res = await startDesignWork(r.id);
							if (!res.ok) toast.error(res.error);
							else router.refresh();
						})
					}
				>
					<Play /> Mulai kerjakan (brief lewat WA)
				</Button>
			)}
			{r.stage !== "acc" && (
				<div className="space-y-2 rounded-[12px] border border-dashed border-border-default p-3">
					<p className="text-[13px] font-medium">
						Upload versi {r.versions.length + 1}
					</p>
					<div className="flex flex-wrap gap-1.5">
						{FRAME_SIZES.map((f) => (
							<button
								key={f}
								type="button"
								onClick={() => {
									setFrame(f);
									if (file) pick(file);
								}}
								className={`h-8 rounded-full border px-3 text-[13px] ${frame === f ? "border-foreground bg-foreground text-background" : "border-border-subtle"}`}
							>
								{f}
								{r.size === f ? " · pesanan" : ""}
							</button>
						))}
					</div>
					{r.size && frame !== r.size && (
						<p className="text-[12.5px] text-amber-700">
							Pesanan klien {r.size}. ACC nanti tertahan kalau ukurannya beda.
						</p>
					)}
					<label className="flex cursor-pointer items-center gap-2 text-[13px]">
						<Upload className="size-4" />
						<span className="underline">
							{file ? file.name : "Pilih PNG overlay (maks 25 MB)"}
						</span>
						<input
							type="file"
							accept="image/png"
							className="sr-only"
							onChange={(e) => pick(e.target.files?.[0] ?? null)}
						/>
					</label>
					{warn && <p className="text-[12.5px] text-amber-700">{warn}</p>}
					<input
						className="h-9 w-full rounded-full border border-border-subtle bg-card px-4 text-[13px]"
						placeholder="Catatan untuk klien (opsional)"
						value={note}
						onChange={(e) => setNote(e.target.value)}
					/>
					<Button
						size="sm"
						disabled={busy || !file || warn === "File harus PNG."}
						onClick={upload}
					>
						{busy ? <Loader2 className="animate-spin" /> : <Upload />} Kirim ke
						klien
					</Button>
				</div>
			)}
			<div className="flex gap-2">
				<input
					className="h-9 flex-1 rounded-full border border-border-subtle bg-card px-4 text-[13px]"
					placeholder="Balas komentar klien"
					value={comment}
					onChange={(e) => setComment(e.target.value)}
				/>
				<Button
					size="sm"
					variant="outline"
					disabled={pending || !comment.trim()}
					onClick={() =>
						start(async () => {
							const res = await adminCommentDesign(r.id, comment);
							if (!res.ok) toast.error(res.error);
							else {
								setComment("");
								router.refresh();
							}
						})
					}
				>
					<Send /> Kirim
				</Button>
			</div>
		</div>
	);
}

/**
 * Referensi & logo klien (portal atau ditempel tim dari WA): poster, flyer,
 * banner, key visual — bahan brief untuk desain custom. Gambar tampil
 * sebagai pratinjau supaya desainer tidak perlu membuka satu per satu.
 */
export function ReferensiFiles({ r }: { r: DesignRequestView }) {
	const router = useRouter();
	const confirm = useConfirm();
	const [busy, setBusy] = useState(false);

	async function upload(files: File[]) {
		setBusy(true);
		let ok = 0;
		for (const file of files) {
			try {
				const f = await compressImage(file, {
					targetMaxBytes: 3 * 1024 * 1024,
				}).catch(() => file);
				const up = await requestReferensiUpload(r.id, {
					type: f.type,
					size: f.size,
				});
				if (!up.ok) throw new Error(up.error);
				const put = await fetch(up.uploadUrl, {
					method: "PUT",
					body: f,
					headers: { "content-type": f.type },
				});
				if (!put.ok)
					throw new Error("Upload gagal. Cek koneksi lalu coba lagi.");
				const res = await addReferensi(r.id, {
					kind: "referensi",
					path: up.path,
					name: file.name,
				});
				if (!res.ok) throw new Error(res.error);
				ok++;
			} catch (e) {
				toast.error(
					`${file.name}: ${e instanceof Error ? e.message : "gagal diunggah"}`,
				);
			}
		}
		if (ok) {
			toast.success(`${ok} referensi ditambahkan`);
			router.refresh();
		}
		setBusy(false);
	}

	async function hapus(id: string, name: string | null) {
		if (
			!(await confirm({
				title: "Hapus referensi ini?",
				description: name ?? undefined,
				confirmLabel: "Hapus",
				variant: "destructive",
			}))
		)
			return;
		const res = await hapusReferensi(id);
		if (!res.ok) toast.error(res.error);
		else router.refresh();
	}

	if (!r.files.length && r.stage === "acc") return null;
	return (
		<div className="space-y-2">
			{r.files.length > 0 && (
				<p className="text-[13px] font-medium">
					Referensi klien · {r.files.length}
				</p>
			)}
			<div className="flex flex-wrap gap-2">
				{r.files.map((f) => (
					<div key={f.id} className="group relative">
						<a
							href={f.url ?? "#"}
							target="_blank"
							rel="noopener"
							title={f.keterangan ?? f.file_name ?? undefined}
							className="flex size-24 items-center justify-center overflow-hidden rounded-xl border border-border-subtle bg-secondary"
						>
							{f.pdf || !f.url ? (
								<span className="flex flex-col items-center gap-1 px-2 text-center text-[11px] text-muted-foreground">
									<FileText className="size-5" />
									<span className="line-clamp-2 break-all">
										{f.file_name ?? "PDF"}
									</span>
								</span>
							) : (
								// biome-ignore lint/performance/noImgElement: signed URL privat.
								<img
									src={f.url}
									alt={f.file_name ?? "Referensi"}
									width={96}
									height={96}
									className="size-full object-cover"
								/>
							)}
						</a>
						{(f.kind === "logo" ||
							f.keterangan?.startsWith("desain_final")) && (
							<span className="absolute bottom-1 left-1 rounded-full bg-background/90 px-1.5 text-[11px] font-medium">
								{f.kind === "logo" ? "Logo" : "Desain final"}
							</span>
						)}
						<button
							type="button"
							aria-label={`Hapus ${f.file_name ?? "referensi"}`}
							onClick={() => hapus(f.id, f.file_name)}
							className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full border border-border-subtle bg-card text-muted-foreground shadow-sm hover:text-foreground"
						>
							<X className="size-3.5" />
						</button>
					</div>
				))}
				{r.stage !== "acc" && (
					<label
						className={`flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border-default px-2 text-center text-[11.5px] text-muted-foreground hover:text-foreground ${busy ? "pointer-events-none opacity-60" : ""}`}
					>
						{busy ? (
							<Loader2 className="size-5 animate-spin" />
						) : (
							<Plus className="size-5" />
						)}
						Tambah referensi dari WA
						<input
							type="file"
							multiple
							accept="image/*,application/pdf"
							className="sr-only"
							disabled={busy}
							onChange={(e) => {
								const files = Array.from(e.target.files ?? []);
								e.target.value = "";
								if (files.length) upload(files);
							}}
						/>
					</label>
				)}
			</div>
		</div>
	);
}
