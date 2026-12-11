import {
	AlertOctagon,
	AlertTriangle,
	Boxes,
	CheckCircle2,
	Layers,
	Plus,
	Wallet2,
} from "lucide-react";
import { Suspense } from "react";
import { ItemCreatedToast } from "@/components/items/item-created-toast";
import { Container } from "@/components/layout/container";
import { SectionHeader } from "@/components/layout/section-header";
import { KpiRow } from "@/components/operations/_shared/kpi-row";
import { KpiCard } from "@/components/operations/kpi-card";
import { buttonVariants } from "@/components/ui/button";
import Link from "@/components/ui/intent-link";
import { AdvancedLanding } from "@/components/warehouse/advanced/advanced-landing";
import {
	type BundleRow,
	BundlesGrid,
} from "@/components/warehouse/bundles/bundles-grid";
import { ForecastView } from "@/components/warehouse/forecast/forecast-view";
import type {
	MarketListEntry,
	MarketListItem,
	SupplierOption,
} from "@/components/warehouse/market-list/market-list-table";
import { MarketListTable } from "@/components/warehouse/market-list/market-list-table";
import type {
	PembelianItemOption,
	PembelianSupplierOption,
} from "@/components/warehouse/pembelian/pembelian-dialog";
import { WarehouseRealtimeSync } from "@/components/warehouse/realtime-sync";
import {
	type ConsumableRow,
	ConsumablesTable,
	type EquipmentRow,
	EquipmentTable,
	type MovementRow,
	MovementsLog,
} from "@/components/warehouse/warehouse-tables";
import { WarehouseTabs } from "@/components/warehouse/warehouse-tabs";
import { computeForecast, type ForecastResult } from "@/lib/actions/forecast";
import { loadCashAccounts } from "@/lib/finance/cash-accounts";
import { filterEmoneyAccounts } from "@/lib/finance/emoney";
import { loadSinkingFundOptions } from "@/lib/finance/sinking-options";
import { formatRupiah } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export default async function WarehousePage({
	searchParams,
}: {
	searchParams: Promise<{ tab?: string; from?: string; to?: string }>;
}) {
	const params = await searchParams;
	const tab = params.tab?.trim() || "forecast";

	const supabase = await createClient();

	// Forecast is the default surface — "what will upcoming events need vs stock".
	let forecast: ForecastResult | null = null;
	if (tab === "forecast") {
		forecast = await computeForecast(supabase);
	}

	const [
		consumablesResult,
		equipmentResult,
		stockLevelsResult,
		suppliersForPembelianRes,
	] = await Promise.all([
		supabase
			.from("inventory_items")
			// Left embed (NOT !inner): item tanpa baris items_inventory_config tetap
			// muncul — kalau di-inner-join, item yang config-nya gagal dibuat akan
			// hilang dari daftar & KPI dan tak bisa di-restock. cfg null di-handle
			// di mapping bawah.
			.select(
				`id, sku, name, unit, unit_conversion, min_stock_alert,
					 purchase_price_avg, is_active,
					 config:items_inventory_config(
					   preferred_supplier_id,
					   supplier:suppliers!items_inventory_config_preferred_supplier_id_fkey(name)
					 )`,
			)
			.eq("category", "inventory")
			.is("deleted_at", null)
			.order("name", { ascending: true }),
		supabase
			.from("inventory_items")
			// Left embed (NOT !inner): aset tanpa baris items_fixed_asset_config tetap
			// muncul daripada hilang diam-diam.
			.select(
				`id, sku, name, purchase_price, condition, current_location, is_active,
					 config:items_fixed_asset_config(
					   asset_number, serial_number, acquisition_type,
					   purchase_price, useful_life_months, depreciation_start_date,
					   current_location
					 )`,
			)
			.eq("category", "fixed_asset")
			.is("deleted_at", null)
			.order("name", { ascending: true }),
		// Batched stock levels — one grouped query instead of fetching the
		// entire stock_movements table and computing per-item in JS (which
		// was O(items × movements)). See get_stock_levels migration.
		supabase.rpc("get_stock_levels"),
		// Suppliers (ringan) untuk quick-restock dialog "Belanja Kritis" —
		// independen, jadi ikut di-batch di sini, bukan round-trip terpisah.
		supabase
			.from("suppliers")
			.select("id, name, default_payment_term, default_top_days")
			.is("deleted_at", null)
			.eq("is_active", true)
			.order("name"),
	]);

	type RawConsumable = {
		id: string;
		sku: string;
		name: string;
		unit: string;
		unit_conversion: unknown;
		min_stock_alert: number;
		purchase_price_avg: number;
		is_active: boolean;
		config:
			| {
					preferred_supplier_id: string | null;
					supplier: { name: string } | Array<{ name: string }> | null;
			  }
			| Array<{
					preferred_supplier_id: string | null;
					supplier: { name: string } | Array<{ name: string }> | null;
			  }>
			| null;
	};
	const consumables: ConsumableRow[] = (
		(consumablesResult.data ?? []) as RawConsumable[]
	).map((r) => {
		const cfg = Array.isArray(r.config) ? r.config[0] : r.config;
		const sup = Array.isArray(cfg?.supplier) ? cfg?.supplier[0] : cfg?.supplier;
		return {
			id: r.id,
			sku: r.sku,
			name: r.name,
			unit: r.unit,
			unit_conversion: r.unit_conversion,
			min_stock_alert: r.min_stock_alert,
			purchase_price_avg: r.purchase_price_avg,
			is_active: r.is_active,
			preferred_supplier_id: cfg?.preferred_supplier_id ?? null,
			preferred_supplier_name: sup?.name ?? null,
		};
	});

	const pembelianSuppliers: PembelianSupplierOption[] =
		(suppliersForPembelianRes.data ?? []) as PembelianSupplierOption[];

	// Pemilih "Uang diambil dari" di dialog Catat Pembelian. Tanpa ini
	// pilihannya tidak muncul dan belanja tunai diam-diam keluar dari Kas Tunai.
	// Kartu e-toll disaring: belanja ke supplier bukan kebutuhan transportasi.
	const pembelianCashAccounts = filterEmoneyAccounts(
		await loadCashAccounts(supabase),
		false,
	).map((a) => ({ code: a.code, name: a.name }));
	const pembelianSinkingFunds = await loadSinkingFundOptions(supabase);

	// Map consumables → PembelianItemOption shape (subset of fields).
	const pembelianItems: PembelianItemOption[] = consumables
		.filter((c) => c.is_active)
		.map((c) => ({
			id: c.id,
			sku: c.sku,
			name: c.name,
			unit: c.unit,
			unit_conversion:
				(c.unit_conversion as Record<string, number> | null) ?? null,
			preferred_supplier_id: c.preferred_supplier_id,
			preferred_supplier_name: c.preferred_supplier_name,
		}));

	type RawEquipment = {
		id: string;
		sku: string;
		name: string;
		purchase_price: number | null;
		condition: string | null;
		current_location: string | null;
		is_active: boolean;
		config:
			| {
					asset_number: string | null;
					serial_number: string | null;
					acquisition_type: string | null;
					purchase_price: number | string | null;
					useful_life_months: number | null;
					depreciation_start_date: string | null;
					current_location: string | null;
			  }
			| Array<{
					asset_number: string | null;
					serial_number: string | null;
					acquisition_type: string | null;
					purchase_price: number | string | null;
					useful_life_months: number | null;
					depreciation_start_date: string | null;
					current_location: string | null;
			  }>
			| null;
	};
	const equipment: EquipmentRow[] = (
		(equipmentResult.data ?? []) as RawEquipment[]
	).map((r) => {
		const cfg = Array.isArray(r.config) ? r.config[0] : r.config;
		return {
			id: r.id,
			sku: r.sku,
			name: r.name,
			// Prefer config purchase_price (satellite) over legacy base column
			purchase_price: cfg?.purchase_price
				? Number(cfg.purchase_price)
				: r.purchase_price,
			condition: r.condition,
			current_location: cfg?.current_location ?? r.current_location,
			is_active: r.is_active,
			asset_number: cfg?.asset_number ?? null,
			serial_number: cfg?.serial_number ?? null,
			acquisition_type:
				(cfg?.acquisition_type as
					| "new_commercial"
					| "used_commercial"
					| "owner_contribution"
					| null) ?? "new_commercial",
			useful_life_months: cfg?.useful_life_months ?? null,
			depreciation_start_date: cfg?.depreciation_start_date ?? null,
		};
	});
	// JANGAN telan error: kalau get_stock_levels gagal (timeout/RLS), data null
	// → map kosong → SEMUA item terbaca stok 0 → seluruh katalog tampak "habis"
	// (alarm palsu massal) & Nilai HPP = 0. Tandai gagal supaya UI render "—".
	const stockLoadFailed = Boolean(stockLevelsResult.error);
	if (stockLoadFailed) {
		console.error(
			"[warehouse] get_stock_levels failed:",
			stockLevelsResult.error?.message,
		);
	}
	const stockLevels = new Map<string, number>(
		(
			(stockLevelsResult.data ?? []) as Array<{
				item_id: string;
				stock: number;
			}>
		).map((r) => [r.item_id, Number(r.stock)]),
	);

	// Keyed by consumable id (0 when no movements) — identical contents to the
	// previous per-item computeStock map, just sourced from the batched RPC.
	const stockByItem = new Map<string, number>();
	for (const item of consumables) {
		stockByItem.set(item.id, stockLevels.get(item.id) ?? 0);
	}

	const totalSkus = consumables.length + equipment.length;
	// Floor stok minus ke 0: persediaan negatif (celah data) tak boleh menekan
	// nilai total jadi understated — itu dikoreksi via Stock Opname, bukan uang.
	const totalHpp = consumables.reduce(
		(s, c) =>
			s + Math.max(0, stockByItem.get(c.id) ?? 0) * (c.purchase_price_avg ?? 0),
		0,
	);

	let criticalCount = 0;
	let emptyCount = 0;
	for (const c of consumables) {
		const s = stockByItem.get(c.id) ?? 0;
		if (s <= 0) emptyCount++;
		else if (c.min_stock_alert > 0 && s <= c.min_stock_alert) criticalCount++;
	}

	let movementsLog: MovementRow[] = [];
	if (tab === "movements") {
		const fromDate = params.from?.trim();
		const toDate = params.to?.trim();
		let mq = supabase
			.from("stock_movements")
			.select(
				`
				id, ref_id, item_id, direction, quantity, unit_cost, source, supplier_id,
				notes, created_at,
				performed_by_user:users!stock_movements_performed_by_fkey(full_name),
				item:inventory_items!stock_movements_item_id_fkey(name, sku, unit),
				supplier:suppliers!stock_movements_supplier_id_fkey(name)
			`,
			)
			.order("created_at", { ascending: false })
			.limit(200);
		if (fromDate) mq = mq.gte("created_at", fromDate);
		if (toDate) {
			const end = new Date(toDate);
			end.setHours(23, 59, 59, 999);
			mq = mq.lte("created_at", end.toISOString());
		}
		const { data } = await mq;
		movementsLog = (data ?? []).map((m) => ({
			...m,
			performed_by_user: Array.isArray(m.performed_by_user)
				? m.performed_by_user[0]
				: m.performed_by_user,
			item: Array.isArray(m.item) ? m.item[0] : m.item,
			supplier: Array.isArray(m.supplier) ? m.supplier[0] : m.supplier,
		})) as MovementRow[];
	}

	// Market List data
	let marketItems: MarketListItem[] = [];
	let marketEntries: MarketListEntry[] = [];
	let marketSuppliers: SupplierOption[] = [];
	if (tab === "market") {
		const [itemsRes, entriesRes, suppliersRes] = await Promise.all([
			supabase
				.from("inventory_items")
				.select(
					"id, sku, name, unit, unit_conversion, purchase_price_avg, category",
				)
				.is("deleted_at", null)
				.eq("is_active", true)
				.order("category")
				.order("name"),
			supabase
				.from("supplier_prices")
				.select(
					"id, supplier_id, item_id, pack_price, pack_size, pack_unit, is_primary, notes, supplier:suppliers!supplier_prices_supplier_id_fkey(name)",
				),
			supabase
				.from("suppliers")
				.select("id, name")
				.is("deleted_at", null)
				.eq("is_active", true)
				.order("name"),
		]);
		marketItems = (itemsRes.data ?? []) as MarketListItem[];
		marketEntries = (
			(entriesRes.data ?? []) as Array<{
				id: string;
				supplier_id: string;
				item_id: string;
				pack_price: number;
				pack_size: number | string;
				pack_unit: string;
				is_primary: boolean;
				notes: string | null;
				supplier: { name: string } | { name: string }[] | null;
			}>
		).map((r) => {
			const sup = Array.isArray(r.supplier) ? r.supplier[0] : r.supplier;
			return {
				id: r.id,
				supplier_id: r.supplier_id,
				supplier_name: sup?.name ?? "—",
				item_id: r.item_id,
				pack_price: Number(r.pack_price),
				pack_size: Number(r.pack_size),
				pack_unit: r.pack_unit,
				is_primary: r.is_primary,
				notes: r.notes,
			};
		});
		marketSuppliers = (suppliersRes.data ?? []) as SupplierOption[];
	}

	// Bundles data
	let bundleRows: BundleRow[] = [];
	let bundlesActiveCount = 0;
	let bundlesIncompleteCount = 0;
	let bundlesTotalHpp = 0;
	if (tab === "bundles") {
		// Bundle price source: inventory_items.purchase_price_avg (canonical,
		// ter-sync dari Market List primary supplier via trigger). Sebelumnya
		// baca dari items_inventory_config satellite yang stale.
		const { data: bundlesData } = await supabase
			.from("item_bundles")
			.select(
				`id, sku, name, is_active,
				 components:bundle_components(
				   item_id, qty,
				   item:inventory_items!bundle_components_item_id_fkey(id, sku, name, unit, purchase_price_avg)
				 )`,
			)
			.is("deleted_at", null)
			.order("name");

		type RawBundle = {
			id: string;
			sku: string;
			name: string;
			is_active: boolean;
			components: Array<{
				item_id: string;
				qty: number | string;
				item: {
					id: string;
					sku: string;
					name: string;
					unit: string;
					purchase_price_avg: number | string | null;
				} | null;
			}>;
		};

		// stockByItem dari atas (uses movements aggregate) → max-buildable calc
		bundleRows = ((bundlesData ?? []) as unknown as RawBundle[]).map((b) => {
			const comps = (b.components ?? []).map((c) => {
				const avg = Number(c.item?.purchase_price_avg ?? 0);
				const qty = Number(c.qty);
				const componentStock = c.item_id
					? (stockByItem.get(c.item_id) ?? 0)
					: 0;
				const buildable = qty > 0 ? Math.floor(componentStock / qty) : 0;
				return {
					qty,
					item: c.item
						? { sku: c.item.sku, name: c.item.name, unit: c.item.unit }
						: null,
					avg,
					lineCost: avg * qty,
					componentStock,
					buildable,
				};
			});
			const totalHpp = comps.reduce((s, c) => s + c.lineCost, 0);
			// Max bundles buildable = min(buildable per component). Kalau ada
			// komponen 0, hasilnya 0 (bottleneck logic).
			const maxBuildable =
				comps.length > 0 ? Math.min(...comps.map((c) => c.buildable)) : 0;
			return {
				id: b.id,
				sku: b.sku,
				name: b.name,
				is_active: b.is_active,
				componentCount: comps.length,
				totalHpp,
				maxBuildable,
				components: comps,
			};
		});

		for (const b of bundleRows) {
			if (!b.is_active) continue;
			bundlesActiveCount++;
			if (b.maxBuildable === 0) bundlesIncompleteCount++;
			bundlesTotalHpp += b.totalHpp;
		}
	}

	// Dynamic action button per tab
	const primaryActionHref =
		tab === "bundles"
			? "/warehouse/bundles/new"
			: tab === "fixed_asset"
				? "/warehouse/items/new?category=fixed_asset"
				: tab === "consumables"
					? "/warehouse/items/new?category=inventory"
					: "/warehouse/items/new";
	const primaryActionLabel =
		tab === "bundles"
			? "Tambah set"
			: tab === "fixed_asset"
				? "Tambah aset"
				: tab === "consumables"
					? "Tambah persediaan"
					: "Tambah barang";

	return (
		<Container size="xl" className="space-y-3">
			<WarehouseRealtimeSync />
			<SectionHeader
				title="Warehouse"
				description="Stok persediaan, alat, supplier, dan riwayat keluar-masuk barang."
				actions={
					<Link
						href={primaryActionHref}
						className={buttonVariants({ variant: "default", className: "h-9" })}
					>
						<Plus className="size-4" />
						{primaryActionLabel}
					</Link>
				}
			/>

			<WarehouseTabs current={tab} />

			{stockLoadFailed && (
				<div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-700 dark:text-amber-300">
					<AlertTriangle className="size-4 shrink-0" />
					<span>
						Stok gagal dimuat — angka stok &amp; nilai HPP mungkin tidak akurat.
						Muat ulang halaman; kalau tetap, cek koneksi database.
					</span>
				</div>
			)}

			{/* Kebutuhan Event merangkum dirinya sendiri di ForecastView. */}
			{tab !== "forecast" && (
				<KpiRow>
					{tab === "bundles" ? (
						<>
							<KpiCard
								label="Set aktif"
								value={bundlesActiveCount.toLocaleString("id-ID")}
								hint={`dari ${bundleRows.length} set`}
								icon={Boxes}
								accent="primary"
							/>
							<KpiCard
								label="Siap dipakai"
								value={
									bundlesActiveCount === 0
										? "—"
										: `${bundlesActiveCount - bundlesIncompleteCount} / ${bundlesActiveCount}`
								}
								hint={
									bundlesIncompleteCount === 0 && bundlesActiveCount > 0
										? "stok semua set cukup"
										: `${bundlesIncompleteCount} set kekurangan komponen`
								}
								icon={CheckCircle2}
								accent={bundlesIncompleteCount === 0 ? "emerald" : "amber"}
							/>
							<KpiCard
								label="Nilai bahan semua set"
								value={formatRupiah(bundlesTotalHpp)}
								hint="perkiraan HPP, 1× tiap set"
								icon={Wallet2}
								accent="sky"
							/>
							<KpiCard
								label="Rata-rata komponen"
								value={
									bundleRows.length > 0
										? (
												bundleRows.reduce((s, b) => s + b.componentCount, 0) /
												bundleRows.length
											).toLocaleString("id-ID", { maximumFractionDigits: 1 })
										: "—"
								}
								hint="per set"
								icon={Layers}
							/>
						</>
					) : tab === "consumables" ? (
						// Persediaan (simple surface) — no finance figure; HPP moves to Lanjutan.
						<>
							<KpiCard
								label="Barang aktif"
								value={totalSkus.toLocaleString("id-ID")}
								hint={`${consumables.length} persediaan · ${equipment.length} alat`}
								icon={Layers}
								accent="sky"
							/>
							<KpiCard
								label="Stok menipis"
								value={
									stockLoadFailed ? "—" : criticalCount.toLocaleString("id-ID")
								}
								hint="di bawah batas minimum"
								icon={AlertTriangle}
								accent="amber"
							/>
							<KpiCard
								label="Stok habis"
								value={
									stockLoadFailed ? "—" : emptyCount.toLocaleString("id-ID")
								}
								hint="stok 0 atau minus"
								icon={AlertOctagon}
								accent="rose"
							/>
						</>
					) : (
						// Lanjutan / Aset / Market / Log Mutasi — full finance summary incl HPP.
						<>
							<KpiCard
								label="Nilai stok"
								value={stockLoadFailed ? "—" : formatRupiah(totalHpp)}
								hint="stok × harga rata-rata"
								icon={Wallet2}
								accent="primary"
							/>
							<KpiCard
								label="Barang aktif"
								value={totalSkus.toLocaleString("id-ID")}
								hint={`${consumables.length} persediaan · ${equipment.length} alat`}
								icon={Layers}
								accent="sky"
							/>
							<KpiCard
								label="Stok menipis"
								value={
									stockLoadFailed ? "—" : criticalCount.toLocaleString("id-ID")
								}
								hint="di bawah batas minimum"
								icon={AlertTriangle}
								accent="amber"
							/>
							<KpiCard
								label="Stok habis"
								value={
									stockLoadFailed ? "—" : emptyCount.toLocaleString("id-ID")
								}
								hint="stok 0 atau minus"
								icon={AlertOctagon}
								accent="rose"
							/>
						</>
					)}
				</KpiRow>
			)}

			<div className="space-y-3">
				{tab === "advanced" && <AdvancedLanding />}
				{tab === "forecast" && forecast && (
					<ForecastView
						result={forecast}
						pembelianItems={pembelianItems}
						pembelianSuppliers={pembelianSuppliers}
						pembelianCashAccounts={pembelianCashAccounts}
						pembelianSinkingFunds={pembelianSinkingFunds}
					/>
				)}
				{tab === "consumables" && (
					<ConsumablesTable
						rows={consumables}
						stockEntries={Array.from(stockByItem.entries())}
						pembelianItems={pembelianItems}
						pembelianSuppliers={pembelianSuppliers}
						pembelianCashAccounts={pembelianCashAccounts}
						pembelianSinkingFunds={pembelianSinkingFunds}
						stockUnknown={stockLoadFailed}
					/>
				)}
				{tab === "fixed_asset" && (
					<div className="space-y-3">
						<div className="bg-surface-3 flex items-center justify-between rounded-md px-3 py-2 text-[12px]">
							<span className="text-muted-foreground">
								Kondisi, lokasi, dan siapa yang membawa.
							</span>
							<Link
								href="/warehouse/assets"
								className="text-primary inline-flex items-center gap-1 font-medium hover:underline"
							>
								<Wallet2 className="size-3.5" />
								Daftar aset (keuangan)
							</Link>
						</div>
						<EquipmentTable rows={equipment} />
					</div>
				)}
				{tab === "market" && (
					<MarketListTable
						items={marketItems}
						entries={marketEntries}
						suppliers={marketSuppliers}
					/>
				)}
				{tab === "movements" && (
					<MovementsLog
						rows={movementsLog}
						defaultFrom={params.from}
						defaultTo={params.to}
					/>
				)}
				{tab === "bundles" && <BundlesGrid rows={bundleRows} />}
			</div>
			{/* Konfirmasi setelah menambah item — dititipkan lewat query oleh
			    server action, karena redirect membuang state form. */}
			<Suspense fallback={null}>
				<ItemCreatedToast />
			</Suspense>
		</Container>
	);
}
