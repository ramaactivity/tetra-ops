"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/get-user";
import { todayWIB } from "@/lib/dates";
import {
	issuePaidDocCore,
	syncDocClientsFromEvent,
} from "@/lib/documents/invoice";
import {
	type IssuedPaymentDoc,
	logPaymentCore,
	PAYMENT_TYPES,
} from "@/lib/finance/payment-core";
import { tagihanEvent } from "@/lib/finance/tagihan";
import { formatRupiah } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { notifyTelegramPaymentReversed } from "@/lib/telegram/notify";

const PaymentInputSchema = z.object({
	amount: z.coerce.number().int().positive("Jumlah harus lebih dari 0"),
	payment_date: z.iso.date("Format tanggal tidak valid"),
	bank_account_id: z.uuid("Pilih bank account"),
	payment_type: z.enum(PAYMENT_TYPES, "Pilih tipe pembayaran"),
	proof_url: z
		.string()
		.trim()
		.url("Harus URL valid")
		.max(500)
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	notes: z
		.string()
		.trim()
		.max(500)
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
	payer_name: z
		.string()
		.trim()
		.max(120)
		.optional()
		.or(z.literal(""))
		.transform((v) => (v ? v : null)),
});

export type PaymentInput = z.infer<typeof PaymentInputSchema>;

type PaymentErrors = Partial<Record<keyof PaymentInput | "_form", string[]>>;

export type PaymentFormState =
	| {
			errors?: PaymentErrors;
			values?: Record<string, string>;
			success?: true;
			/** Dokumen yang langsung terbit (kuitansi + invoice sisa / nota). */
			docs?: IssuedPaymentDoc[];
			lunas?: boolean;
	  }
	| undefined;

async function requireOwnerLevel() {
	const me = await getCurrentUser();
	if (!me) throw new Error("Unauthorized");
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner") {
		throw new Error("Forbidden — owner-level only");
	}
	return me;
}

function snapshotValues(formData: FormData): Record<string, string> {
	const keys = [
		"amount",
		"payment_date",
		"bank_account_id",
		"payment_type",
		"proof_url",
		"notes",
		"payer_name",
	];
	return Object.fromEntries(
		keys.map((k) => [k, String(formData.get(k) ?? "")]),
	);
}

export async function logPayment(
	eventId: string,
	projectId: string,
	_prev: PaymentFormState,
	formData: FormData,
): Promise<PaymentFormState> {
	try {
		const me = await requireOwnerLevel();

		const parsed = PaymentInputSchema.safeParse({
			amount: formData.get("amount"),
			payment_date: formData.get("payment_date"),
			bank_account_id: formData.get("bank_account_id"),
			payment_type: formData.get("payment_type"),
			proof_url: formData.get("proof_url") ?? "",
			notes: formData.get("notes") ?? "",
			payer_name: formData.get("payer_name") ?? "",
		});
		if (!parsed.success) {
			return {
				errors: parsed.error.flatten().fieldErrors as PaymentErrors,
				values: snapshotValues(formData),
			};
		}

		const supabase = await createClient();
		// Guard (settled/cutoff/overpay) + RPC jurnal + notif + dokumen otomatis
		// ada di satu inti yang juga dipakai tool agent catat_pembayaran.
		const res = await logPaymentCore(
			supabase,
			{
				eventId,
				amount: parsed.data.amount,
				paymentDate: parsed.data.payment_date,
				bankAccountId: parsed.data.bank_account_id,
				paymentType: parsed.data.payment_type,
				proofUrl: parsed.data.proof_url,
				notes: parsed.data.notes,
				payerName: parsed.data.payer_name,
			},
			me.profile.id,
		);
		if (!res.ok) {
			return {
				errors: { [res.field]: [res.error] } as PaymentErrors,
				values: snapshotValues(formData),
			};
		}

		revalidatePath(`/operations/${projectId}`);
		revalidatePath(`/operations/${projectId}/payments`);
		if (res.docs.length > 0) revalidatePath("/finance/dokumen");
		return { success: true, docs: res.docs, lunas: res.lunas };
	} catch (err) {
		// Catch-all so an unhandled throw never bubbles to the global error
		// boundary (which shows the generic "Ada yang ngga beres" page). Surface
		// the actual message inline so user can react. Also logs to Vercel.
		console.error("[logPayment] unexpected throw:", err);
		const message = err instanceof Error ? err.message : String(err);
		return {
			errors: { _form: [`Unexpected: ${message}`] },
			values: snapshotValues(formData),
		};
	}
}

/**
 * Ganti nama pengirim pembayaran yang sudah tercatat (mis. PIC vendor
 * berganti). Kuitansinya ikut: "Telah terima dari" = nama ini; dikosongkan →
 * kembali ke pihak yang ditagih.
 */
export async function setPayerName(
	projectId: string,
	paymentId: string,
	name: string,
): Promise<{ error?: string }> {
	try {
		await requireOwnerLevel();
		const supabase = await createClient();
		const { data: pay, error } = await supabase
			.from("payments")
			.update({ payer_name: name.trim().slice(0, 120) || null })
			.eq("id", paymentId)
			.select("event_id")
			.maybeSingle();
		if (error) return { error: error.message };
		if (!pay) return { error: "Pembayaran tidak ditemukan." };
		await syncDocClientsFromEvent(supabase, pay.event_id as string);
		revalidatePath(`/operations/${projectId}/payments`);
		revalidatePath("/finance/dokumen");
		return {};
	} catch (err) {
		return { error: err instanceof Error ? err.message : "Gagal menyimpan" };
	}
}

/**
 * Lampirkan bukti transfer ke pembayaran yang sudah tercatat TANPA foto
 * (25 Nov: Drive penuh → foto bukti pelunasan Shella tidak tersimpan, dan tidak
 * ada jalan melampirkannya belakangan). Hanya mengisi yang kosong — bukti yang
 * sudah ada tidak bisa ditimpa dari sini.
 */
export async function attachPaymentProof(
	projectId: string,
	paymentId: string,
	url: string,
): Promise<{ error?: string }> {
	try {
		await requireOwnerLevel();
		const link = url.trim();
		if (link.length > 500 || !/^https?:\/\//.test(link) || !URL.canParse(link))
			return { error: "Link bukti tidak valid." };
		const supabase = await createClient();
		const { data, error } = await supabase
			.from("payments")
			.update({ proof_url: link })
			.eq("id", paymentId)
			.is("proof_url", null)
			.select("id")
			.maybeSingle();
		if (error) return { error: error.message };
		if (!data) return { error: "Pembayaran ini sudah punya bukti." };
		revalidatePath(`/operations/${projectId}/payments`);
		return {};
	} catch (err) {
		return { error: err instanceof Error ? err.message : "Gagal menyimpan" };
	}
}

export async function reversePayment(
	projectId: string,
	id: string,
	reason: string,
): Promise<{ error?: string }> {
	try {
		const me = await requireOwnerLevel();

		const supabase = await createClient();

		// Guard: pembayaran ada, belum di-reverse, & event belum settled.
		// Mirror logPayment — kalau event sudah settle, pembayaran terkunci;
		// reverse di sini menaikkan kembali remaining_balance & memunculkan
		// event yang sudah selesai sebagai piutang lagi (desync AR vs settlement).
		const { data: pay } = await supabase
			.from("payments")
			.select("event_id, is_reversed, amount")
			.eq("id", id)
			.maybeSingle();
		if (!pay) return { error: "Pembayaran tidak ditemukan." };
		if (pay.is_reversed) return { error: "Pembayaran ini sudah di-reverse." };
		const { data: settled } = await supabase
			.from("event_settlements")
			.select("id")
			.eq("event_id", pay.event_id)
			.eq("is_reopened", false)
			.maybeSingle();
		if (settled) {
			return {
				error:
					"Event sudah di-settle — pembayaran terkunci. Reopen settlement dulu kalau perlu koreksi.",
			};
		}

		// Tandai reversed + jurnal pembalik (Dr 4-100 / Cr Kas) dalam satu RPC atomik.
		const { error } = await supabase.rpc("reverse_payment_je", {
			p_payment_id: id,
			p_actor: me.profile.id,
			p_reason: reason,
		});

		if (error) {
			console.error("[reversePayment] rpc error:", error);
			return { error: error.message };
		}

		// Best-effort: kabari grup Telegram owner pembayaran dibatalkan.
		await notifyTelegramPaymentReversed(pay.event_id, {
			amount: Number(pay.amount) || 0,
			reason,
		});

		revalidatePath(`/operations/${projectId}`);
		revalidatePath(`/operations/${projectId}/payments`);
		return {};
	} catch (err) {
		console.error("[reversePayment] unexpected throw:", err);
		return {
			error: err instanceof Error ? err.message : String(err),
		};
	}
}

/**
 * PPh yang dipotong klien (DR-115) — klien korporat menyetorkannya ke kantor
 * pajak atas nama Tetra, jadi bagian tagihan itu lunas tanpa uang masuk.
 * Tidak ada jurnal: kas memang tidak bertambah; settle menghitung pendapatan
 * = grand_total − PPh. amount 0 = hapus catatan.
 */
export async function setPphDipotong(
	projectId: string,
	eventId: string,
	amount: number,
	date: string,
): Promise<{ error?: string; notaLunas?: { id: string; docNumber: string } }> {
	try {
		const me = await requireOwnerLevel();
		const nominal = Math.round(Number(amount));
		if (!Number.isFinite(nominal) || nominal < 0)
			return { error: "Nominal PPh tidak valid." };
		if (nominal > 0 && !z.iso.date().safeParse(date).success)
			return { error: "Pilih tanggal potong." };

		const supabase = await createClient();
		const [{ data: ev, error: evErr }, { data: settled }] = await Promise.all([
			supabase
				.from("events")
				.select(
					"grand_total, total_paid, pph_dipotong, vendor_commission_mode, vendor_commission_amount",
				)
				.eq("id", eventId)
				.maybeSingle(),
			supabase
				.from("event_settlements")
				.select("id")
				.eq("event_id", eventId)
				.eq("is_reopened", false)
				.maybeSingle(),
		]);
		if (evErr) return { error: evErr.message };
		if (!ev) return { error: "Event tidak ditemukan." };
		if (settled)
			return {
				error:
					"Event sudah di-settle — buka ulang settle dulu supaya untungnya ikut dihitung ulang.",
			};

		// Batas = sisa tagihan tanpa PPh lama (yang sedang diganti).
		const lama = Number(ev.pph_dipotong) || 0;
		const { sisa } = tagihanEvent({
			...ev,
			total_paid: (Number(ev.total_paid) || 0) - lama,
		});
		if (nominal > sisa)
			return {
				error: `PPh melebihi sisa tagihan (${formatRupiah(sisa)}).`,
			};

		const { error } = await supabase
			.from("events")
			.update({
				pph_dipotong: nominal,
				pph_dipotong_date: nominal > 0 ? date : null,
			})
			.eq("id", eventId);
		if (error) return { error: error.message };
		const { error: recalcErr } = await supabase.rpc(
			"recalculate_event_payment_status",
			{ p_event_id: eventId },
		);
		if (recalcErr) return { error: recalcErr.message };

		// PPh menutup sisa → nota lunas terbit seperti pelunasan biasa.
		let notaLunas: { id: string; docNumber: string } | undefined;
		if (nominal > 0 && nominal === sisa && sisa < tagihanEvent(ev).billable) {
			const r = await issuePaidDocCore(
				createAdminClient(),
				eventId,
				"nota_lunas",
				me.profile.id,
				todayWIB(),
			);
			if (r.ok) notaLunas = { id: r.id, docNumber: r.docNumber };
			else console.error("[setPphDipotong] nota lunas:", r.error);
		}

		revalidatePath(`/operations/${projectId}`);
		revalidatePath(`/operations/${projectId}/payments`);
		revalidatePath("/finance/dokumen");
		return { notaLunas };
	} catch (err) {
		return { error: err instanceof Error ? err.message : "Gagal menyimpan" };
	}
}
