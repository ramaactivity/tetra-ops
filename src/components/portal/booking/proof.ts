"use client";

import {
	requestProofUpload,
	submitDpTransfer,
	submitPelunasanTransfer,
} from "@/lib/actions/portal-booking";
import { compressImage } from "@/lib/crew/image-compression";

const PROOF_OK = /\.(jpe?g|png|heic|heif|webp|pdf)$/i;

/** Cek file bukti sebelum diunggah; string = pesan error untuk klien. */
export function proofError(f: File): string | null {
	if (!PROOF_OK.test(f.name))
		return "Format belum didukung. Pakai JPG, PNG, HEIC, atau PDF.";
	if (f.size > 10 * 1048576) return "File lebih dari 10 MB. Coba kompres dulu.";
	return null;
}

/**
 * Unggah bukti transfer ke R2 lalu ajukan ke admin. Satu jalur untuk layar
 * sukses booking dan kartu DP/pelunasan di halaman akun. Melempar Error berisi pesan klien.
 */
export async function sendDpProof(
	code: string,
	file: File,
	amount: number,
	bankAccountId: string,
	kind: "dp" | "pelunasan" = "dp",
): Promise<void> {
	const f =
		file.type.startsWith("image/") && file.type !== "image/heic"
			? await compressImage(file, { targetMaxBytes: 2 * 1024 * 1024 })
			: file;
	const up = await requestProofUpload(code, { type: f.type, size: f.size });
	if (!up.ok) throw new Error(up.error);
	const put = await fetch(up.uploadUrl, {
		method: "PUT",
		body: f,
		headers: { "content-type": f.type },
	});
	if (!put.ok)
		throw new Error("Upload bukti gagal. Cek koneksi lalu coba lagi.");
	const r = await (kind === "dp" ? submitDpTransfer : submitPelunasanTransfer)(
		code,
		{ amount, bankAccountId, path: up.path },
	);
	if (!r.ok) throw new Error(r.error);
}
