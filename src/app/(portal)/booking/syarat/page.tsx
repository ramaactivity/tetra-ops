import { SYARAT, SYARAT_LINKS } from "@/components/portal/booking/content";

export const metadata = { title: "Syarat booking & privasi" };

/**
 * Ringkasan syarat yang disetujui klien di form booking. Isinya dari SYARAT
 * (content.ts), sama dengan lembar S&K di wizard; sumber resmi tetap tetraphoto.com.
 */
export default function SyaratPage() {
	return (
		<div className="wrap" style={{ paddingBottom: 60 }}>
			<a href="/booking" className="link cap">
				← Kembali ke booking
			</a>
			<h1 className="h1" style={{ margin: "16px 0 6px" }}>
				Syarat booking
			</h1>
			<p className="body">
				Ringkasan dari halaman resmi Tetra Photobooth. Yang berlaku adalah isi
				lengkapnya di tautan di bawah.
			</p>

			{SYARAT.map(([title, items]) => (
				<Section key={title} title={title}>
					{items.map((t) => (
						<li key={t}>{t}</li>
					))}
				</Section>
			))}

			<section
				id="privasi"
				className="card"
				style={{ marginTop: 14, display: "grid", gap: 8 }}
			>
				<h2 className="h2">Baca lengkapnya</h2>
				{SYARAT_LINKS.map(([label, href]) => (
					<a
						key={href}
						className="link"
						href={href}
						target="_blank"
						rel="noopener"
					>
						{label}
					</a>
				))}
			</section>
		</div>
	);
}

function Section({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<section className="card" style={{ marginTop: 14 }}>
			<h2 className="h2" style={{ marginBottom: 8 }}>
				{title}
			</h2>
			<ul
				className="body"
				style={{ paddingLeft: 18, display: "grid", gap: 6, margin: 0 }}
			>
				{children}
			</ul>
		</section>
	);
}
