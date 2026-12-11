import { Archive } from "lucide-react";
import { KlienExplorer } from "@/components/contacts/klien-explorer";
import { Container } from "@/components/layout/container";
import { SectionHeader } from "@/components/layout/section-header";
import { buttonVariants } from "@/components/ui/button";
import Link from "@/components/ui/intent-link";
import { daftarKlien, type EventKontak } from "@/lib/contacts/klien";
import { todayWIB } from "@/lib/dates";
import { phoneTail } from "@/lib/leads/contacts";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Kontak › Klien (audit kontak #5): diturunkan dari event, jadi klien baru
 * otomatis masuk dan nomor yang diubah di Edit booking langsung terlihat.
 * Tabel kontak lama (impor) tetap ada di /contacts/arsip.
 */
export default async function KlienPage() {
	const supabase = await createClient();
	const [events, { data: vendors, error: vErr }] = await Promise.all([
		fetchAllRows<EventKontak>(
			(from, to) =>
				supabase
					.from("events")
					.select(
						"project_id, event_title, event_date, status, channel, vendor_name, vendor_contact, client_name, client_org, client_wa, klien_wa, client_instagram",
					)
					.is("deleted_at", null)
					.order("event_date")
					.order("id")
					.range(from, to),
			"events",
		),
		supabase.from("contacts").select("phone").eq("type", "vendor"),
	]);
	if (vErr) throw new Error(`contacts: ${vErr.message}`);
	const nomorVendor = new Set(
		(vendors ?? [])
			.map((v) => phoneTail(v.phone as string | null))
			.filter((t): t is string => !!t),
	);
	const klien = daftarKlien(events, todayWIB(), nomorVendor);
	const tanpaNomor = klien.filter((k) => !k.wa).length;

	return (
		<Container size="xl" className="space-y-3">
			<SectionHeader
				as="h1"
				eyebrow="Kontak"
				title="Klien"
				description={`${klien.length} klien dari semua event, otomatis. Nomor & nama diubah lewat Edit booking acaranya.${tanpaNomor ? ` ${tanpaNomor} klien belum punya nomor sendiri (yang tercatat nomor WO/pemesan).` : ""}`}
				actions={
					<Link
						href="/contacts/arsip"
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						<Archive className="size-4" />
						<span className="hidden sm:inline">Arsip impor</span>
					</Link>
				}
			/>
			<KlienExplorer klien={klien} />
		</Container>
	);
}
