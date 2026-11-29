/**
 * Bagi rata sewa mobil ke event-event yang memakainya (urutan = jam mulai).
 * Sisa pembulatan rupiah jatuh ke event pertama, jadi jumlah bagian = total.
 */
export function bagiRata(total: number, n: number): number[] {
	if (n <= 0) return [];
	const base = Math.floor(total / n);
	return Array.from({ length: n }, (_, i) =>
		i === 0 ? total - base * (n - 1) : base,
	);
}
