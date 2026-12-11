"use client";

import { Users } from "lucide-react";
import {
	type CatalogColumn,
	CatalogExplorer,
} from "@/components/catalog/catalog-explorer";
import Link from "@/components/ui/intent-link";
import type { AcaraRingkas, Klien } from "@/lib/contacts/klien";
import { instagramUrl } from "@/lib/events/instagram";
import { formatDateID } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";

function Acara({ a, label }: { a: AcaraRingkas; label: string }) {
	return (
		<Link
			href={`/operations/${a.project_id}`}
			className="hover:underline"
			title={a.judul}
		>
			<span className="text-muted-foreground">{label}</span>{" "}
			<span className="tabular">{formatDateID(a.tanggal)}</span>
		</Link>
	);
}

const columns: CatalogColumn<Klien>[] = [
	{
		key: "nama",
		header: "Klien",
		cell: (k) => <span className="font-medium text-foreground">{k.nama}</span>,
	},
	{
		key: "wa",
		header: "WA klien",
		cell: (k) =>
			k.wa ? (
				<a
					href={waLink(k.wa) ?? undefined}
					target="_blank"
					rel="noopener noreferrer"
					className="tabular text-link text-sm hover:underline"
				>
					{k.wa}
				</a>
			) : (
				<span className="text-sm text-amber-800">Belum ada</span>
			),
	},
	{
		key: "acara",
		header: "Acara",
		cell: (k) => (
			<span className="text-sm sm:whitespace-nowrap">
				<span className="tabular">{k.jumlah}×</span>
				{" · "}
				{k.berikut ? (
					<Acara a={k.berikut} label="berikutnya" />
				) : k.terakhir ? (
					<Acara a={k.terakhir} label="terakhir" />
				) : null}
			</span>
		),
	},
	{
		key: "lewat",
		header: "Lewat / pemesan",
		cell: (k) =>
			k.lewat.length || k.pemesan ? (
				<span className="text-sm text-muted-foreground">
					{[k.lewat.join(", "), k.pemesan && `pemesan ${k.pemesan}`]
						.filter(Boolean)
						.join(" · ")}
				</span>
			) : (
				<span className="text-sm text-muted-foreground">Langsung</span>
			),
	},
	{
		key: "instagram",
		header: "Instagram",
		cell: (k) =>
			k.instagram.length ? (
				<span className="text-sm">
					{k.instagram.map((h, i) => (
						<span key={h}>
							{i > 0 && ", "}
							<a
								href={instagramUrl(h)}
								target="_blank"
								rel="noopener noreferrer"
								className="text-link hover:underline"
							>
								@{h}
							</a>
						</span>
					))}
				</span>
			) : (
				<span className="text-sm text-muted-foreground">—</span>
			),
	},
];

const KATEGORI: Record<string, string> = {
	mendatang: "Ada acara mendatang",
	lewat: "Sudah lewat",
};

export function KlienExplorer({ klien }: { klien: Klien[] }) {
	return (
		<CatalogExplorer
			rows={klien}
			columns={columns}
			getId={(k) => k.kunci}
			titleKey="nama"
			searchText={(k) =>
				`${k.nama} ${k.wa ?? ""} ${(k.wa ?? "").replace(/^0/, "62")} ${k.pemesan ?? ""} ${k.instagram.join(" ")} ${k.lewat.join(" ")}`
			}
			searchPlaceholder="Cari nama, nomor, IG, WO…"
			getCategory={(k) => (k.mendatang ? "mendatang" : "lewat")}
			categoryLabel={(v) => KATEGORI[v] ?? v}
			emptyIcon={Users}
			emptyTitle="Belum ada klien"
			emptyDescription="Klien muncul otomatis begitu event dibuat."
		/>
	);
}
