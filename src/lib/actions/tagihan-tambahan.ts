"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { reopenSettlement, settleEvent } from "@/lib/actions/settle-event";
import { getCurrentUser } from "@/lib/auth/get-user";
import { todayWIB } from "@/lib/dates";
import {
	allocateNumber,
	clientFromEvent,
	defaultSignerId,
	getOrCreateInvoice,
} from "@/lib/documents/invoice";
import {
	eventInfoFromEvent,
	itemsFromEvent,
	loadEventForPdfById,
} from "@/lib/documents/load";
import { itemsTambahan, tambahkanAddons } from "@/lib/documents/tambahan";
import { addDays, defaultTerms } from "@/lib/documents/types";
import {
	BOOKING_EDIT_SELECT,
	bookingDefaultsFromEvent,
	bookingFormData,
} from "@/lib/events/booking-defaults";
import { formatRupiah } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

const Input = z.object({
	items: z
		.array(
			z.object({
				addon_id: z.uuid(),
				quantity: z.number().int().min(1).max(99),
				unit_price: z.number().int().min(1).max(100_000_000),
			}),
		)
		.min(1)
		.max(10),
	settleUlang: z.boolean(),
});

export type TagihanTambahanResult =
	| { ok: true; docId: string; docNumber: string; pesan: string }
	| { ok: false; error: string };

/**
 * Tagihan tambahan setelah event lunas (Rama 4 Des 2026 — Yessi pesan voucher
 * dadakan setelah nota lunas terkirim). Add-on masuk ke event (satu sumber:
 * Billing, piutang, laporan untung), invoice utama dibekukan, dan terbit
 * invoice baru bernomor sendiri berisi baris tambahan saja. Event yang sudah
 * di-settle dibuka lalu (opsional) di-settle ulang supaya untung, bagi hasil,
 * dan dana cadangan ikut. Tidak mengirim apa pun ke klien.
 */
export async function buatTagihanTambahan(
	projectId: string,
	raw: z.input<typeof Input>,
): Promise<TagihanTambahanResult> {
	const me = await getCurrentUser();
	if (!me || (me.profile.role !== "owner" && me.profile.role !== "super_admin"))
		return {
			ok: false,
			error: "Hanya owner yang bisa membuat tagihan tambahan.",
		};
	const parsed = Input.safeParse(raw);
	if (!parsed.success)
		return { ok: false, error: "Isian tagihan tidak valid." };
	const { items, settleUlang } = parsed.data;
	const supabase = await createClient();
	const today = todayWIB();

	const { data: ev, error } = await supabase
		.from("events")
		.select(`${BOOKING_EDIT_SELECT}, status, deleted_at, payment_status`)
		.eq("project_id", projectId)
		.maybeSingle();
	if (error || !ev || ev.deleted_at)
		return { ok: false, error: error?.message ?? "Event tidak ditemukan." };
	if (ev.status === "cancelled")
		return { ok: false, error: "Event sudah dibatalkan." };
	if (ev.payment_status !== "paid")
		return {
			ok: false,
			error:
				"Event belum lunas — tambahkan add-on lewat Edit booking (invoice ikut diperbarui).",
		};

	const { data: master, error: mErr } = await supabase
		.from("addons")
		.select("id, name, price")
		.in(
			"id",
			items.map((i) => i.addon_id),
		);
	if (mErr) return { ok: false, error: mErr.message };
	const cur = bookingDefaultsFromEvent(ev);
	const addons = tambahkanAddons(
		cur.addons ?? [],
		items,
		new Map((master ?? []).map((a) => [a.id as string, Number(a.price)])),
	);
	if ("error" in addons) return { ok: false, error: addons.error };

	const before = await loadEventForPdfById(supabase, ev.id);
	if (!before) return { ok: false, error: "Event tidak ditemukan." };
	// Invoice utama harus ada dulu supaya yang dibekukan = tagihan lama.
	const main = await getOrCreateInvoice(supabase, ev.id, me.profile.id, today);
	if (!main.ok) return main;
	const { data: mainDoc } = await supabase
		.from("documents")
		.select(
			"gross_up_enabled, gross_up_rate, signer_id, signer_name, signer_position",
		)
		.eq("id", main.id)
		.single();

	const names = (master ?? []).map((a) => a.name).join(", ");
	const { data: settled } = await supabase
		.from("event_settlements")
		.select("id")
		.eq("event_id", ev.id)
		.maybeSingle();
	if (settled) {
		const ro = await reopenSettlement(
			ev.id,
			projectId,
			`Tagihan tambahan setelah lunas: ${names}`,
		);
		if (!ro.ok)
			return { ok: false, error: `Gagal membuka settlement: ${ro.error}` };
	}

	// Draf invoice tambahan lebih dulu: keberadaannya yang membekukan invoice
	// utama saat event disimpan (syncDocNumbersFromEvent).
	const signer = mainDoc?.signer_id ? null : await defaultSignerId(supabase);
	let docNumber: string;
	try {
		docNumber = await allocateNumber(supabase, "invoice", today);
	} catch (e) {
		return await gagal(e instanceof Error ? e.message : "Gagal alokasi nomor");
	}
	const grossUp = mainDoc?.gross_up_enabled === true;
	const dueDate = addDays(today, 7);
	const { data: doc, error: dErr } = await supabase
		.from("documents")
		.insert({
			doc_type: "invoice",
			doc_number: docNumber,
			event_id: null,
			tambahan_event_id: ev.id,
			client: clientFromEvent(before),
			event_info: eventInfoFromEvent(before),
			items: [],
			discount: 0,
			gross_up_enabled: grossUp,
			gross_up_rate: mainDoc?.gross_up_rate ?? undefined,
			// Acara sudah lewat: ketentuan DP/H-1 tidak relevan, pajak tetap.
			terms: [
				"Pembayaran paling lambat pada tanggal jatuh tempo di atas.",
				defaultTerms("invoice", grossUp).split("\n").at(-1),
			].join("\n"),
			signer_id: mainDoc?.signer_id ?? signer?.id ?? null,
			signer_name: mainDoc?.signer_name ?? signer?.name ?? null,
			signer_position: mainDoc?.signer_position ?? signer?.position ?? null,
			issued_at: today,
			due_date: dueDate,
			notes: `Tambahan pesanan setelah invoice ${main.docNumber} lunas.`,
			status: "draft",
			created_by: me.profile.id,
		})
		.select("id")
		.single();
	if (dErr || !doc)
		return await gagal(dErr?.message ?? "Gagal membuat invoice");

	const { updateBookingCore } = await import("@/lib/actions/bookings");
	const upd = await updateBookingCore(
		supabase,
		ev.id,
		// Tenggat sisa tagihan = tenggat invoice tambahan (bukan pelunasan lama
		// yang sudah lewat → status "telat" palsu).
		bookingFormData({ ...cur, addons, due_date: dueDate }),
		{ silent: true },
	);
	if (!upd.ok) {
		await supabase
			.from("documents")
			.update({ status: "void" })
			.eq("id", doc.id);
		const msg = Object.values(upd.errors ?? {})
			.flat()
			.filter(Boolean)
			.join("; ");
		return await gagal(msg || "Gagal menyimpan add-on ke event");
	}

	const after = await loadEventForPdfById(supabase, ev.id);
	const baru = after
		? itemsTambahan(itemsFromEvent(before), itemsFromEvent(after))
		: [];
	const { error: uErr } = await supabase
		.from("documents")
		.update({ items: baru, status: "sent" })
		.eq("id", doc.id);
	if (uErr) console.error("[tagihan-tambahan] isi invoice:", uErr.message);

	let pesanSettle = "";
	if (settled) {
		if (settleUlang) {
			const st = await settleEvent(ev.id, projectId);
			pesanSettle = st.ok
				? " Event di-settle ulang."
				: ` Settle ulang gagal (${st.error}) — settle dari halaman rekap.`;
		} else {
			pesanSettle = " Event menunggu settle ulang di halaman rekap.";
		}
	}
	revalidatePath(`/operations/${projectId}`, "layout");
	revalidatePath("/finance/dokumen");
	const selisih = after ? after.grand_total - before.grand_total : 0;
	return {
		ok: true,
		docId: doc.id as string,
		docNumber,
		pesan: `Invoice ${docNumber} dibuat, tagihan naik ${formatRupiah(selisih)}.${pesanSettle}`,
	};

	// Gagal setelah settlement dibuka → tutup lagi seperti semula.
	async function gagal(msg: string): Promise<TagihanTambahanResult> {
		if (settled) {
			const st = await settleEvent(ev?.id as string, projectId);
			if (!st.ok)
				msg += ` (settlement masih terbuka: ${st.error} — settle dari halaman rekap)`;
		}
		return { ok: false, error: msg };
	}
}
