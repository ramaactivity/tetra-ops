/** Kerangka tenang saat halaman klien dimuat (audit portal P3 #20); satu warna, denyut ≥0,8 s. */
export default function PortalLoading() {
	return (
		<main className="wrap" style={{ paddingTop: 48 }} aria-busy="true">
			<span className="sr-only">Memuat…</span>
			<div className="skel" style={{ height: 34, width: "70%" }} />
			<div
				className="skel"
				style={{ height: 14, width: "90%", marginTop: 16 }}
			/>
			<div
				className="skel"
				style={{ height: 14, width: "60%", marginTop: 8 }}
			/>
			<div
				className="skel"
				style={{ height: 160, marginTop: 28, borderRadius: 20 }}
			/>
			<div
				className="skel"
				style={{ height: 96, marginTop: 12, borderRadius: 20 }}
			/>
		</main>
	);
}
