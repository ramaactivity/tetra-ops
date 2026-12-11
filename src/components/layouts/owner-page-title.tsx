"use client";

import {
	AlertTriangle,
	Archive,
	BanknoteArrowDown,
	Bell,
	BookOpen,
	Box,
	Briefcase,
	Brush,
	Building2,
	Calendar,
	CalendarRange,
	ChevronLeft,
	ClipboardList,
	Coins,
	Contact,
	Eye,
	FileBarChart,
	FileText,
	Frame,
	Globe,
	HandCoins,
	Handshake,
	Inbox,
	KanbanSquare,
	Landmark,
	LayoutDashboard,
	LayoutTemplate,
	type LucideIcon,
	MessageCircle,
	Newspaper,
	NotebookText,
	Package,
	Palette,
	PiggyBank,
	Receipt,
	Repeat,
	Scale,
	Settings,
	ShoppingCart,
	Sparkles,
	TrendingUp,
	Truck,
	UsersRound,
	Wallet,
	Wrench,
} from "lucide-react";
import { usePathname } from "next/navigation";
import Link from "@/components/ui/intent-link";
import { cn } from "@/lib/utils";

/**
 * <OwnerPageTitle /> — current page name shown as a soft pill (icon + label) in
 * the topbar, replacing the non-functional search. Resolves the most specific
 * route match so sub-pages read their own label/icon. Mirrors the sidebar.
 */
const ROUTES: Array<[string, string, LucideIcon]> = [
	["/dashboard", "Dashboard", LayoutDashboard],
	["/operations/booking-masuk", "Booking Masuk", Inbox],
	["/operations/portal", "Booking Portal", Globe],
	["/operations/packages", "Paket", Box],
	["/operations/addons", "Add-on", Sparkles],
	["/operations/backdrops", "Backdrop", Frame],
	["/operations/calendar", "Kalender", Calendar],
	["/operations/board", "Pipeline", KanbanSquare],
	["/operations/team", "Team", UsersRound],
	["/operations", "Operations", Briefcase],
	["/design/portal", "Antrean Desain", Brush],
	["/design/templates", "Template Frame", LayoutTemplate],
	["/design", "Asset & Design", Palette],
	["/billing/uang-masuk", "Uang Masuk", BanknoteArrowDown],
	["/billing", "Billing", Receipt],
	["/warehouse/purchases", "Pembelian", ShoppingCart],
	["/warehouse/suppliers", "Supplier", Truck],
	["/warehouse/purchase-requests", "Permintaan", ClipboardList],
	["/warehouse/stock-take", "Stock Opname", ClipboardList],
	["/warehouse/asset-check", "Cek Alat", Wrench],
	["/warehouse/wastage", "Wastage", AlertTriangle],
	["/warehouse", "Warehouse", Package],
	["/finance/bulanan", "Bulanan", CalendarRange],
	["/finance/buku-kas", "Buku Kas", NotebookText],
	["/finance/tagihan-rutin", "Tagihan rutin", Repeat],
	["/finance/reports", "Laporan", FileBarChart],
	["/finance/accounting", "Jurnal & Akun", BookOpen],
	["/finance/dokumen", "Dokumen", FileText],
	["/finance/arsip-nota", "Arsip Nota", Archive],
	["/finance/payables", "Hutang Dagang", Scale],
	["/finance/hutang-owner", "Hutang Owner", HandCoins],
	["/finance/bagi-hasil", "Bagi Hasil Owner", Coins],
	["/finance/vendors", "Komisi", Handshake],
	["/finance/bank-accounts", "Rekening Bank", Landmark],
	["/finance/sinking-funds", "Dana Cadangan", PiggyBank],
	["/finance/reconciliation", "Rekonsiliasi", Scale],
	["/finance", "Finance", Wallet],
	["/leads", "Leads", MessageCircle],
	["/contacts", "Kontak", Contact],
	["/vendors", "Vendor", Handshake],
	["/venues", "Venue", Building2],
	["/website/seo-geo", "SEO & GEO", TrendingUp],
	["/website/artikel", "Artikel Website", Newspaper],
	["/website/pengunjung", "Pengunjung Website", Eye],
	["/reminders", "Reminders", MessageCircle],
	["/notifications", "Notifications", Bell],
	["/reports", "Reports", FileText],
	["/settings/dokumen", "Penanda Tangan", FileText],
	["/settings", "Settings", Settings],
];

const PILL_CLS =
	"inline-flex h-9 items-center gap-2 rounded-full border border-border-subtle bg-card pl-3 pr-4 shadow-[var(--shadow-level-1)] md:border-transparent md:bg-secondary md:shadow-none";

export function OwnerPageTitle() {
	const pathname = usePathname();
	const match = ROUTES.find(
		([href]) => pathname === href || pathname.startsWith(`${href}/`),
	);
	const [href, label, Icon] = match ?? ["", "Tetra Ops", LayoutDashboard];

	// On a sub-page (deeper than its section root) the pill becomes the BACK
	// control → goes to the section root. Keeps the back affordance in the topbar
	// instead of a lone in-page link that leaves a big empty band. Global rule.
	const isSubPage = Boolean(match) && pathname !== href;

	if (isSubPage) {
		return (
			<Link
				href={href}
				aria-label={`Kembali ke ${label}`}
				className={cn(
					PILL_CLS,
					"transition-colors hover:bg-secondary md:hover:bg-muted",
				)}
			>
				<ChevronLeft
					className="size-[17px] shrink-0 text-muted-foreground"
					strokeWidth={2}
				/>
				<span className="truncate text-[14px] font-semibold text-foreground">
					{label}
				</span>
			</Link>
		);
	}

	return (
		<span className={PILL_CLS}>
			<Icon
				className="size-[17px] shrink-0 text-muted-foreground"
				strokeWidth={2}
			/>
			<span className="truncate text-[14px] font-semibold text-foreground">
				{label}
			</span>
		</span>
	);
}
