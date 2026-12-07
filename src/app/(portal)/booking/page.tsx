import { dig } from "@/components/portal/booking/logic";
import { BookingWizard } from "@/components/portal/booking/wizard";
import { labelKlien, shownPath } from "@/lib/design/template-name";
import { getPortalPerson } from "@/lib/portal/auth";
import { readBookingLink } from "@/lib/portal/booking-link";
import { configNumber, loadCatalog } from "@/lib/portal/data";
import { signedUrls } from "@/lib/portal/design-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { toWaPhone } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";
export const metadata = { title: "Booking" };

export default async function BookingPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const { t } = await searchParams;
	// Link terisi dari bot WA: nomor terbukti lewat chat, tanpa sesi (sekali pakai, 48 jam).
	const link = await readBookingLink(typeof t === "string" ? t : null);
	const [catalog, session, dpMin, biz, tpl, bank] = await Promise.all([
		loadCatalog(),
		getPortalPerson(),
		configNumber("booking.dp_minimum", 500000),
		createAdminClient()
			.from("system_config")
			.select("value")
			.eq("key", "business_phone")
			.maybeSingle(),
		createAdminClient()
			.from("design_templates")
			.select(
				"id, kode, category, frame_size, orientation, preview_path, preview_filled_path, preview_url",
			)
			.eq("is_active", true)
			.eq("booth_archived", false)
			.order("featured", { ascending: false })
			.order("sort"),
		// Rekening DP (sama dengan halaman akun): tampil + Salin di layar sukses.
		createAdminClient()
			.from("bank_accounts")
			.select("id, bank_name, account_number, account_holder")
			.eq("is_active", true)
			.eq("account_kind", "bank")
			.not("account_number", "is", null)
			.order("is_default_receive", { ascending: false })
			.limit(1)
			.maybeSingle(),
	]);
	// Katalog template asli (Template Frame) untuk layar "Intip desain".
	// 8 contoh per ukuran: urutan katalog (2R dulu) + limit global membuat 4R &
	// polaroid tidak pernah tampil untuk klien yang memilih ukuran itu.
	const perUkuran = new Map<string, number>();
	const tplRows = (tpl.data ?? []).filter((t) => {
		const n = perUkuran.get(t.frame_size as string) ?? 0;
		perUkuran.set(t.frame_size as string, n + 1);
		return n < 8;
	});
	const urls = await signedUrls(
		tplRows.map((t) => shownPath(t)).filter((x): x is string => !!x),
		3600,
	);
	const templates = tplRows
		.map((t, i) => ({
			id: t.id as string,
			name: labelKlien(t as { kode: string | null; frame_size: string }, i + 1),
			category: (t.category as string | null) ?? null,
			frame: t.frame_size as string,
			// Kanvas resmi (checkDesignFile): 2R 1:3, 4R 2:3 / 3:2, polaroid 3:4 —
			// kartu ikut bentuk frame, gambar tidak dipotong.
			ratio:
				t.frame_size === "2R"
					? "1 / 3"
					: t.frame_size === "polaroid"
						? "3 / 4"
						: t.orientation === "landscape"
							? "3 / 2"
							: "2 / 3",
			url:
				(t.preview_url as string | null) ??
				(shownPath(t) ? (urls.get(shownPath(t) as string) ?? null) : null),
		}))
		.filter((t) => t.url);
	// Link basi: isian tetap, nomor tidak dianggap terverifikasi (OTP biasa).
	const person = link && !link.expired ? link.person : session;
	const now = new Date(Date.now() + 7 * 3600_000); // WIB
	return (
		<BookingWizard
			products={catalog.products}
			addons={catalog.addons}
			dpMin={dpMin}
			today={{
				y: now.getUTCFullYear(),
				m: now.getUTCMonth(),
				d: now.getUTCDate(),
			}}
			verifiedPhone={person ? dig(person.phone) : null}
			signedName={person?.name ?? null}
			templates={templates}
			link={
				link && typeof t === "string"
					? {
							token: link.expired ? null : t,
							prefill: link.prefill,
							phone: link.person.phone,
						}
					: null
			}
			bank={
				bank.data
					? {
							id: bank.data.id as string,
							bank: bank.data.bank_name as string,
							number: bank.data.account_number as string,
							holder: bank.data.account_holder as string,
						}
					: null
			}
			adminWa={
				typeof biz.data?.value === "string" ? toWaPhone(biz.data.value) : null
			}
		/>
	);
}
