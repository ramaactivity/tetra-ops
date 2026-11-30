// Kelas dasar semua kolom input (lihat form-fields.tsx untuk alasannya).
// Modul terpisah supaya komponen klien (RupiahInput) & form-fields bisa
// memakainya tanpa saling impor.
export const INPUT_CLASS =
	"h-10 w-full rounded-md border border-border-default bg-background px-3 text-base md:text-fluid-body text-foreground placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:border-destructive aria-invalid:ring-destructive/20 disabled:cursor-not-allowed disabled:opacity-50";
