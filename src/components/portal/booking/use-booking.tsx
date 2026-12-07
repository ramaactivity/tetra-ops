"use client";

/** State & aksi wizard booking (useBooking) — dipecah dari wizard.tsx; layar membaca Ctx. */
import { CirclePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	checkVerification,
	startEmailVerification,
	startWaVerification,
	submitEmailCode,
} from "@/lib/actions/portal-auth";
import {
	bookingLinkOpened,
	checkPromoCode,
	checkSlot,
	createDraftBooking,
	fullDatesOf,
	saveWizardLead,
} from "@/lib/actions/portal-booking";
import {
	addonMax,
	addonRuleError,
	type CatalogProduct,
	LAYOUT_POLAROID_MINGLE,
	type PublicAddonRow,
	parseInstagram,
	pickAddon,
	settleAddons,
} from "@/lib/portal/core";
import "./booking.css";
import type { Prefill } from "@/lib/portal/booking-link";
import {
	ADDON,
	ADDON_ORDER,
	type AddonContent,
	addonGroupContent,
	BACKDROPS,
	BD_COLORS,
	DAY3,
	DAYS,
	EVENTS,
	type EventKind,
	FMT_DB,
	FMTS,
	type Fmt,
	GUEST_EXTRA,
	MON3,
	MONTHS,
	PKG,
	type PkgContent,
} from "./content";
import {
	bar,
	blankDraft,
	type Draft,
	dig,
	firstGap,
	fromIsoDate,
	isMaps,
	iso,
	mapsQ,
	nextScreen,
	prevScreen,
	rp,
	SAVE_KEYS,
	type Screen,
	SEQ,
	valid,
	verified,
	waFmt,
	waLocal,
	type YMD,
} from "./logic";
import type { PvProps } from "./ui";

export const LS = "tetra-booking-v4";
/** Urutan grup add-on di luar ADDON_ORDER: setelah extend (1–2), sebelum add-on booth lain. */
const GROUP_RANK: Record<string, number> = {
	guest_cam: 2.1,
	guest_print: 2.2,
	guest_print_100: 2.2,
	print_station: 2.3,
	print_station_extend: 2.4,
	guest_cam_extra: 2.5,
	tv: 2.6,
};
// Urutan tetap (Rama, 7 Des 2026 — v5.2); rekomendasi per acara cuma lencana, tidak mengubah urutan.
const PKG_ORDER = [
	"photobooth_classic",
	"mingle",
	"videobooth_360",
	"photostage_combo",
	"photostage_only",
	"magazine_combo",
	"magazine_box_only",
	"guest_cam",
	"mingle_file",
];

type Pkg = CatalogProduct & { c: PkgContent; from: string };
export type Add = PublicAddonRow & {
	c: AddonContent;
	priceLine: string;
	min: number;
	step: number;
	max: number | null;
};
export type PromoState =
	| { status: "idle" | "checking" }
	| { status: "err"; error: string }
	| {
			status: "ok";
			code: string;
			label: string;
			discountIdr: number;
			item: string | null;
			expiresAt: string | null;
	  };

type Otp = {
	id: string | null;
	code: string | null;
	waUrl: string | null;
	mode: "wa" | "email";
	state: "" | "wrong" | "expired" | "ok";
	typed: string;
	wait: number;
	error: string;
};
const OTP0: Otp = {
	id: null,
	code: null,
	waUrl: null,
	mode: "wa",
	state: "",
	typed: "",
	wait: 0,
	error: "",
};

export type Ctx = ReturnType<typeof useBooking>;

export type Props = {
	products: CatalogProduct[];
	addons: PublicAddonRow[];
	dpMin: number;
	today: YMD;
	/** Digit nomor sesi portal yang sudah terverifikasi (tanpa 0/62). */
	verifiedPhone: string | null;
	signedName: string | null;
	adminWa: string | null;
	/** Template Frame aktif (pratinjau bertanda tangan). Kosong = pakai tema contoh. */
	templates?: Array<{
		id: string;
		name: string;
		category: string | null;
		frame: string;
		/** CSS aspect-ratio kanvas frame, mis. "1 / 3". */
		ratio: string;
		url: string | null;
	}>;
	/** Link terisi dari bot WA (/booking?t=): isian awal + token sekali pakai. */
	link?: {
		/** null = link basi: isian tetap dipakai, nomor lewat OTP biasa. */
		token: string | null;
		prefill: Prefill;
		phone: string;
	} | null;
};

export function useBooking(p: Props) {
	const router = useRouter();
	const [s, setS] = useState<Draft>(() => ({
		...blankDraft(p.today),
		...(p.verifiedPhone
			? {
					wa: waFmt(p.verifiedPhone),
					waVerified: p.verifiedPhone,
					name: p.signedName ?? "",
				}
			: {}),
	}));
	const [dir, setDir] = useState(1);
	const [editing, setEditing] = useState(false);
	const [resume, setResume] = useState<Draft | null>(null);
	const [offline, setOffline] = useState(false);
	const [manual, setManual] = useState(false);
	const [mT, setMTState] = useState<[number, number]>([16, 30]);
	const [mapsIn, setMapsIn] = useState("");
	const [addOpen, setAddOpen] = useState<string | null>(null);
	const [addFocus, setAddFocus] = useState<string | null>(null);
	const [pvAlt, setPvAlt] = useState<Fmt | null>(null);
	const [touched, setTouched] = useState<Record<string, 1>>({});
	const [full, setFull] = useState<Record<string, Set<string>>>({});
	const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});
	const [otp, setOtp] = useState<Otp>(OTP0);
	const [verifyErr, setVerifyErr] = useState("");
	const [sending, setSending] = useState(false);
	const [submitErr, setSubmitErr] = useState("");
	const [code, setCode] = useState<string | null>(null);
	/** Batas bayar DP sebelum draf kedaluwarsa (client_bookings.expires_at). */
	const [dpUntil, setDpUntil] = useState<Date | null>(null);
	const [mounted, setMounted] = useState(false);
	const [flash, setFlash] = useState(0);
	const advRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const depth = useRef(0);
	/** State terbaru untuk handler async/timer (hindari efek samping di updater). */
	const sRef = useRef(s);
	sRef.current = s;
	const pkgPatch = (cat: string, x: Draft): Partial<Draft> =>
		cat === "guest_cam"
			? {
					// Tanpa booth: durasi tetap (jam Print Station), tanpa cetak/backdrop.
					pkg: cat,
					dur:
						p.products.find((c) => c.category === cat)?.options[0]?.hours ?? 4,
					fmt: null,
					units: 1,
				}
			: {
					pkg: cat,
					dur: x.pkg === cat ? x.dur : null,
					fmt: x.pkg === cat ? x.fmt : null,
				};

	const set = useCallback(
		(patch: Partial<Draft>) => setS((x) => ({ ...x, ...patch })),
		[],
	);

	// ── Derivasi ───────────────────────────────────────────────────────────
	const ev: EventKind | undefined = EVENTS.find((e) => e.id === s.event);
	const rec = (ev ?? EVENTS[5]).rec;
	const pkgs: Pkg[] = useMemo(() => {
		return PKG_ORDER.map((cat) => p.products.find((x) => x.category === cat))
			.filter((x): x is CatalogProduct => !!x && !!PKG[x.category])
			.map((x) => {
				const hrs = x.options.map((o) => o.hours);
				const min = Math.min(...x.options.map((o) => o.price));
				if (x.category === "guest_cam") {
					const tiers = p.addons
						.filter((a) => a.addon_group === "guest_cam")
						.map((a) => a.price);
					return {
						...x,
						c: PKG[x.category],
						from: `mulai ${rp(tiers.length ? Math.min(...tiers) : 0)} · tanpa booth`,
					};
				}
				return {
					...x,
					c: PKG[x.category],
					from: `mulai ${rp(min)} · ${hrs.length > 1 ? `${hrs[0]}–${hrs[hrs.length - 1]}` : hrs[0]} jam`,
				};
			});
	}, [p.products, p.addons]);
	const pk = pkgs.find((x) => x.category === s.pkg) ?? null;
	const hasFmt = pk ? pk.frames.length > 0 : null;
	const frameDb = s.fmt && s.fmt !== "later" ? FMT_DB[s.fmt] : null;
	const settled = useMemo(
		() =>
			settleAddons(p.addons, (a) => (s.adds[a.id] ?? 0) > 0, {
				category: s.pkg,
				frame: frameDb,
				city: s.city,
			}),
		[p.addons, s.adds, s.pkg, frameDb, s.city],
	);
	// Corong booking (DR-091 P2 #15): tiap layar (dan klik "Kirim rincian") dilaporkan sekali per kunjungan halaman
	// → Website › Pengunjung.
	const dilapor = useRef(new Set<string>());
	const lapor = useCallback((langkah: Screen | "rincian") => {
		if (dilapor.current.has(langkah)) return;
		dilapor.current.add(langkah);
		const body = JSON.stringify({
			langkah,
			ref: document.referrer || null,
			utm: new URLSearchParams(location.search).get("utm_source"),
		});
		// sendBeacon tetap terkirim walau halaman ditutup; tanpa dukungan → fetch keepalive.
		if (!navigator.sendBeacon?.("/api/portal/langkah", body))
			fetch("/api/portal/langkah", {
				method: "POST",
				body,
				keepalive: true,
			}).catch(() => {});
	}, []);
	useEffect(() => lapor(s.screen), [s.screen, lapor]);
	// Mingle Polaroid: Layout Polaroid (khusus Mingle) ikut otomatis — itulah
	// selisih harganya (Rama 4 Des 2026); lepas lagi saat ukuran/paket berganti.
	const layoutPol = p.addons.find((a) => a.name === LAYOUT_POLAROID_MINGLE);
	useEffect(() => {
		if (!layoutPol) return;
		const need = s.pkg === "mingle" && frameDb === "polaroid";
		if (need === Boolean(s.adds[layoutPol.id])) return;
		const adds = { ...s.adds };
		if (need) adds[layoutPol.id] = 1;
		else delete adds[layoutPol.id];
		set({ adds });
	}, [s.pkg, frameDb, s.adds, layoutPol, set]);
	const adds: Add[] = useMemo(
		() =>
			[...settled.visible]
				.sort(
					(a, b) =>
						(ADDON_ORDER.indexOf(a.name) + 1 ||
							GROUP_RANK[a.addon_group ?? ""] ||
							99) -
						(ADDON_ORDER.indexOf(b.name) + 1 ||
							GROUP_RANK[b.addon_group ?? ""] ||
							99),
				)
				.map((a) => {
					const c: AddonContent = ADDON[a.name] ??
						GUEST_EXTRA[a.name] ??
						addonGroupContent(a) ?? {
							name: a.name,
							unit: a.unit ?? "unit",
							icon: CirclePlus,
							tint: "#FCFCFA",
							benefit: "",
							desc: a.name,
						};
					return {
						...a,
						c,
						// Harga katalog 0 (flooring backdrop) = belum ada harga tetap.
						priceLine:
							a.price > 0
								? `${rp(a.price)} / ${c.unit}`
								: "Harga dikonfirmasi admin",
						min: Math.max(1, a.min_qty ?? 1),
						step: c.step ?? 1,
						max: addonMax(a),
					};
				}),
		[settled.visible],
	);
	const chosenIds = new Set(settled.chosen.map((a) => a.id));
	const addErr = addonRuleError(settled.chosen, {
		category: s.pkg,
		frame: frameDb,
		city: s.city,
	});
	const durPrice = pk?.options.find((o) => o.hours === s.dur)?.price ?? null;
	const addSum = adds.reduce(
		(t, a) => t + (chosenIds.has(a.id) ? (s.adds[a.id] ?? 0) * a.price : 0),
		0,
	);
	const gross = durPrice !== null ? durPrice * s.units + addSum : 0;
	// Promo: hasil cek terakhir dari server (Booth). Potongan hanya berlaku kalau sah.
	const [promoRes, setPromoRes] = useState<PromoState>({ status: "idle" });
	const promoOff = promoRes.status === "ok" ? promoRes.discountIdr : 0;
	const total = Math.max(0, gross - promoOff);
	const dp = Math.min(p.dpMin, total);
	const shown = useTween(total);

	const dObj = s.date ? new Date(s.date.y, s.date.m, s.date.d) : null;
	const dShort =
		s.date && !s.date.full && dObj
			? `${DAY3[dObj.getDay()]}, ${s.date.d} ${MON3[s.date.m]} ${s.date.y}`
			: "";
	const dateLong =
		s.date && dObj
			? `${DAYS[dObj.getDay()]}, ${s.date.d} ${MONTHS[s.date.m]}`
			: "";
	// Batas pelunasan klien = H-1 (S&K + due_date default bookings.ts).
	const lunas =
		s.date && !s.date.full ? new Date(s.date.y, s.date.m, s.date.d - 1) : null;
	const lunasStr = lunas
		? `${DAY3[lunas.getDay()]}, ${lunas.getDate()} ${MON3[lunas.getMonth()]} ${lunas.getFullYear()}`
		: "";
	const pfmt: Fmt =
		pk && s.fmt && s.fmt !== "later" ? s.fmt : pk ? pk.c.fmt : "polaroid";
	const pv: PvProps = {
		fmt: pfmt,
		title: s.title || ev?.ph || "Nama acaramu",
		date:
			s.date && !s.date.full
				? `${s.date.d} ${MONTHS[s.date.m].toUpperCase()} ${s.date.y}`
				: "TANGGAL ACARAMU",
		kicker: ev?.kicker ?? "",
		theme: s.theme,
	};
	const pvKey = [s.event, s.date?.d, s.title, s.fmt, s.pkg].join("|");
	const slotKey =
		s.date && !s.date.full && s.time && s.time !== "unsure"
			? `${iso(s.date)}|${s.time}`
			: null;
	const busy = slotKey ? !!busyMap[slotKey] : false;
	const v = valid(s);
	const verifiedNow = verified(s);
	const first = s.name.trim().split(" ")[0] ?? "";
	const fmtTxt =
		s.fmt === "later"
			? "Menyusul"
			: s.fmt
				? FMTS.find((f) => f[0] === s.fmt)?.[1]
				: "";
	const bdc = BD_COLORS.find((c) => c[0] === s.bdColor);
	/** bdName = nama di DB (dikirim ke server), bdShow = nama yang dibaca klien. */
	const bdName = bdc?.[1];
	const bdShow = bdc?.[3];

	// ── Efek: mount, autosave, online, history ─────────────────────────────
	// biome-ignore lint/correctness/useExhaustiveDependencies: sekali saat mount; parameter link dibaca sekali saja.
	useEffect(() => {
		setMounted(true);
		// Link dari Hermes/CS/website: ?promo=KODE, ?tanggal=YYYY-MM-DD, ?paket=<kategori> → isi otomatis.
		const q = new URLSearchParams(window.location.search);
		const promo = q.get("promo");
		if (promo) setS((x) => ({ ...x, promo: promo.trim().toUpperCase() }));
		const tgl = fromIsoDate(q.get("tanggal"), p.today);
		if (tgl)
			setS((x) => ({
				...x,
				date: { ...tgl, full: false },
				cal: { y: tgl.y, m: tgl.m },
				calShut: true,
			}));
		const paket = q.get("paket");
		if (paket && p.products.some((c) => c.category === paket))
			setS((x) => ({ ...x, ...pkgPatch(paket, x) }));
		const f = p.link?.prefill;
		if (p.link?.token) bookingLinkOpened(p.link.token).catch(() => {});
		if (f) {
			const ev = EVENTS.find((e) => e.code === f.jenis_acara);
			const tglL = fromIsoDate(f.tanggal ?? null, p.today);
			const prod = p.products.find((c) => c.category === f.paket);
			setS((x) => ({
				...x,
				...(ev ? { event: ev.id } : {}),
				...(tglL
					? {
							date: { ...tglL, full: false },
							cal: { y: tglL.y, m: tglL.m },
							calShut: true,
						}
					: {}),
				...(f.jam ? { time: f.jam } : {}),
				...(f.kota ? { city: f.kota } : {}),
				...(f.venue ? { venue: f.venue } : {}),
				...(f.nama ? { name: f.nama } : {}),
				...(!p.link?.token && p.link?.phone
					? { wa: waFmt(dig(p.link.phone)) }
					: {}),
				...(f.nama_acara ? { title: f.nama_acara } : {}),
				...(prod ? pkgPatch(prod.category, x) : {}),
				...(prod?.options.some((o) => o.hours === f.durasi_jam)
					? { dur: f.durasi_jam as number }
					: {}),
			}));
		}
		try {
			const saved = JSON.parse(
				localStorage.getItem(LS) ?? "null",
			) as Draft | null;
			// Draf lama di layar durasi (dihapus v5.2) → lanjut dari layar paket.
			if (saved && (saved.screen as string) === "dur") saved.screen = "pkg";
			if (saved && SEQ.includes(saved.screen)) setResume(saved);
		} catch {}
		const on = () => setOffline(!navigator.onLine);
		on();
		window.addEventListener("online", on);
		window.addEventListener("offline", on);
		return () => {
			window.removeEventListener("online", on);
			window.removeEventListener("offline", on);
		};
	}, []);

	useEffect(() => {
		if (!mounted || s.screen === "intro" || s.screen === "done") return;
		try {
			const o: Partial<Draft> = {};
			for (const k of SAVE_KEYS) (o as Record<string, unknown>)[k] = s[k];
			localStorage.setItem(LS, JSON.stringify(o));
		} catch {}
	}, [s, mounted]);

	const go = useCallback((screen: Screen, d = 1) => {
		setDir(d);
		setS((x) => ({
			...x,
			screen,
			...(screen === "date" && x.date && !x.date.full ? { calShut: true } : {}),
		}));
		if (d > 0) {
			history.pushState({ bk: screen }, "");
			depth.current++;
		}
		document.querySelectorAll(".bk-scroll").forEach((el) => {
			el.scrollTop = 0;
		});
	}, []);

	const doBack = useCallback(() => {
		const to = prevScreen(sRef.current, hasFmt, editing);
		setDir(-1);
		if (editing) setEditing(false);
		setS((x) => ({ ...x, screen: to }));
	}, [hasFmt, editing]);
	const backRef = useRef(doBack);
	backRef.current = doBack;
	useEffect(() => {
		const onPop = () => {
			depth.current = Math.max(0, depth.current - 1);
			backRef.current();
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	}, []);
	const back = () => {
		if (depth.current > 0) history.back();
		else doBack();
	};

	const next = useCallback(() => {
		const r = nextScreen(sRef.current, hasFmt, editing);
		if (!r.editing && editing) setEditing(false);
		go(r.screen);
	}, [hasFmt, editing, go]);
	const nextRef = useRef(next);
	nextRef.current = next;

	const pick = (patch: Partial<Draft>, adv = true) => {
		set(patch);
		if (advRef.current) clearTimeout(advRef.current);
		if (adv) advRef.current = setTimeout(() => nextRef.current(), 240);
	};

	// Fokus isian pertama di layar baru (kalau masih kosong).
	// biome-ignore lint/correctness/useExhaustiveDependencies: hanya saat layar berganti.
	useEffect(() => {
		const t = setTimeout(() => {
			const el = document.querySelector<HTMLInputElement>(".bk [data-auto]");
			if (el && !el.value && window.matchMedia("(min-width: 1024px)").matches)
				el.focus({ preventScroll: true });
		}, 30);
		return () => clearTimeout(t);
	}, [s.screen]);

	// ── Ketersediaan ───────────────────────────────────────────────────────
	const monthKey = `${s.cal.y}-${s.cal.m}`;
	// "Cek tanggal" di pembuka (DR-091 P3 #18) memakai kalender & data penuh yang sama.
	const [heroCal, setHeroCal] = useState(false);
	const [calFail, setCalFail] = useState<Record<string, boolean>>({});
	useEffect(() => {
		if (
			(s.screen !== "date" && !heroCal) ||
			full[monthKey] ||
			calFail[monthKey]
		)
			return;
		const { y, m } = s.cal;
		const last = new Date(y, m + 1, 0).getDate();
		const tmr = new Date(p.today.y, p.today.m, p.today.d + 1);
		const start =
			y === tmr.getFullYear() && m === tmr.getMonth() ? tmr.getDate() : 1;
		if (y < p.today.y || (y === p.today.y && m < p.today.m)) return;
		fullDatesOf(iso({ y, m, d: start }), iso({ y, m, d: last }))
			.then((r) => {
				if (r.ok) setFull((f) => ({ ...f, [monthKey]: new Set(r.dates) }));
				else setCalFail((f) => ({ ...f, [monthKey]: true }));
			})
			.catch(() => setCalFail((f) => ({ ...f, [monthKey]: true })));
	}, [s.screen, heroCal, s.cal, monthKey, full, calFail, p.today]);

	useEffect(() => {
		if (!slotKey || slotKey in busyMap || !s.date || !s.time) return;
		checkSlot({
			category: s.pkg ?? "photobooth_classic",
			hours: s.dur ?? 2,
			frame: null,
			units: s.units,
			addons: [],
			date: iso(s.date),
			start: s.time,
			city: s.city.trim() || null,
		})
			.then((r) => {
				if (r.ok) setBusyMap((b) => ({ ...b, [slotKey]: !r.available }));
			})
			.catch(() => {});
	}, [slotKey, busyMap, s.date, s.time, s.pkg, s.dur, s.units, s.city]);

	// Tanggal dari link (?tanggal=) belum dicek: begitu data bulannya masuk, tandai kalau ternyata penuh.
	useEffect(() => {
		const d = s.date;
		if (d && !d.full && full[`${d.y}-${d.m}`]?.has(iso(d)))
			setS((x) => ({ ...x, date: { ...d, full: true }, calShut: false }));
	}, [s.date, full]);

	const isFull = (y: number, m: number, d: number) =>
		!!full[`${y}-${m}`]?.has(iso({ y, m, d }));
	const isPast = (y: number, m: number, d: number) =>
		new Date(y, m, d) <= new Date(p.today.y, p.today.m, p.today.d);
	const pickDate = (d: YMD & { full: boolean }) => {
		set({ date: d, calShut: false });
		if (!d.full) setTimeout(() => set({ calShut: true }), 500);
	};

	// ── Verifikasi WA (klien kirim kode ke WA Tetra) ───────────────────────
	const startVerify = async (stay = false) => {
		setVerifyErr("");
		const r = await startWaVerification({
			phone: waLocal(s.wa),
			name: s.name.trim(),
		}).catch(() => null);
		if (!r || !r.ok) {
			const msg = r?.error ?? "Gagal menyiapkan verifikasi. Coba lagi, ya.";
			if (stay) setOtp((o) => ({ ...o, error: msg }));
			else setVerifyErr(msg);
			return;
		}
		setOtp({ ...OTP0, id: r.id, code: r.code, waUrl: r.waUrl, wait: 45 });
		if (!stay) go("otp");
	};
	const toEmail = async () => {
		const r = await startEmailVerification({
			phone: waLocal(s.wa),
			name: s.name.trim(),
			email: s.email.trim(),
		}).catch(() => null);
		if (!r || !r.ok)
			return setOtp((o) => ({
				...o,
				error: r?.error ?? "Gagal mengirim email. Coba lagi, ya.",
			}));
		setOtp({ ...OTP0, id: r.id, mode: "email", wait: 45 });
	};
	const verifiedOk = useCallback(() => {
		setOtp((o) => ({ ...o, state: "ok", error: "" }));
		setS((x) => ({ ...x, waVerified: dig(x.wa) }));
		setTimeout(() => {
			if (sRef.current.screen === "otp") nextRef.current();
		}, 600);
	}, []);

	useEffect(() => {
		if (s.screen !== "otp" || !otp.id || otp.state === "ok") return;
		const t = setInterval(() => {
			setOtp((o) => (o.wait > 0 ? { ...o, wait: o.wait - 1 } : o));
		}, 1000);
		return () => clearInterval(t);
	}, [s.screen, otp.id, otp.state]);

	useEffect(() => {
		if (s.screen !== "otp" || !otp.id || otp.mode !== "wa" || otp.state) return;
		const id = otp.id;
		const t = setInterval(async () => {
			const r = await checkVerification(id).catch(() => null);
			if (r?.status === "selesai") {
				clearInterval(t);
				verifiedOk();
			} else if (r?.status === "kedaluwarsa") {
				clearInterval(t);
				setOtp((o) => ({ ...o, state: "expired" }));
			}
		}, 3000);
		return () => clearInterval(t);
	}, [s.screen, otp.id, otp.mode, otp.state, verifiedOk]);

	const onEmailCode = async (raw: string) => {
		const c = raw.replace(/\D/g, "").slice(0, 6);
		setOtp((o) => ({ ...o, typed: c, state: c.length < 6 ? "" : o.state }));
		if (c.length < 6 || !otp.id) return;
		const r = await submitEmailCode(otp.id, c).catch(() => null);
		if (r?.ok) verifiedOk();
		else setOtp((o) => ({ ...o, state: "wrong" }));
	};

	// Lead: setelah nomor terverifikasi, isian disimpan ke server (jeda 1,5 dtk)
	// supaya admin bisa follow-up kalau klien berhenti sebelum kirim.
	const leadKey =
		verifiedNow && !code && SEQ.includes(s.screen)
			? JSON.stringify([s, total])
			: null;
	// biome-ignore lint/correctness/useExhaustiveDependencies: dipicu oleh leadKey saja.
	useEffect(() => {
		if (!leadKey) return;
		const t = setTimeout(() => {
			saveWizardLead({
				screen: s.screen,
				snapshot: {
					acara: ev?.label ?? null,
					kategori: ev?.code ?? null,
					tanggal: s.date && !s.date.full ? iso(s.date) : null,
					jam: s.time,
					kota: s.city || null,
					venue: s.venue || null,
					paket: pk?.c.name ?? null,
					durasi: s.dur,
					unit: s.units,
					format: s.fmt,
					backdrop: s.backdrop,
					tambahan: adds
						.filter((a) => chosenIds.has(a.id))
						.map((a) => `${a.c.name} ×${s.adds[a.id]}`),
					nama_cetak: s.title || null,
					nama: s.name || null,
					email: s.email || null,
					instagram: parseInstagram(s.ig),
					wo: s.wo === "yes" ? s.woName || "ya" : null,
					total: total || null,
				},
			}).catch(() => {});
		}, 1500);
		return () => clearTimeout(t);
	}, [leadKey]);

	// Cek promo ke server; diulang otomatis saat total berubah supaya potongan tetap benar.
	const applyPromo = useCallback(async (code: string, t: number) => {
		if (!code.trim()) return setPromoRes({ status: "idle" });
		setPromoRes((r) => ({ ...r, status: "checking" }) as PromoState);
		const r = await checkPromoCode(code, t).catch(() => null);
		if (!r)
			return setPromoRes({
				status: "err",
				error: "Kode belum bisa dicek. Coba lagi, ya.",
			});
		if (!r.ok) return setPromoRes({ status: "err", error: r.error });
		setS((x) => ({ ...x, promo: r.code }));
		setPromoRes({
			status: "ok",
			code: r.code,
			label: r.label,
			discountIdr: r.discountIdr,
			item: r.item,
			expiresAt: r.expiresAt,
		});
	}, []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: hanya saat kode/total berubah.
	useEffect(() => {
		if (!mounted || !s.promo) return;
		const t = setTimeout(() => applyPromo(s.promo, gross), 400);
		return () => clearTimeout(t);
	}, [mounted, gross]);

	// ── Kirim ──────────────────────────────────────────────────────────────
	const submit = async () => {
		if (!pk || !s.date || !s.dur) return;
		setSending(true);
		setSubmitErr("");
		const asWo = s.wo === "yes";
		const r = await createDraftBooking({
			...(p.link?.token ? { linkToken: p.link.token } : {}),
			selection: {
				category: pk.category,
				hours: s.dur,
				frame: hasFmt && s.fmt && s.fmt !== "later" ? FMT_DB[s.fmt] : null,
				units: s.units,
				addons: adds
					.filter((a) => chosenIds.has(a.id))
					.map((a) => ({ id: a.id, qty: s.adds[a.id] })),
				date: iso(s.date),
				start: s.time && s.time !== "unsure" ? s.time : null,
				city: s.city.trim() || null,
			},
			consent: true,
			...(promoRes.status === "ok" ? { promo: promoRes.code } : {}),
			asWo,
			client: asWo && v.woWa ? { phone: waLocal(s.woWa) } : undefined,
			detail: {
				nama_acara: s.title.trim(),
				kategori: ev?.code,
				venue_nama: s.venue.trim() || undefined,
				venue_kota: s.city.trim(),
				maps_url: s.mapsUrl || undefined,
				email: s.email.trim() || undefined,
				...(parseInstagram(s.ig).length
					? { instagram: parseInstagram(s.ig) }
					: {}),
				backdrop: s.backdrop ?? undefined,
				backdrop_warna: s.backdrop === "tetra" ? bdName : undefined,
				izin_portofolio: s.portfolio,
				...(asWo
					? { wo_nama: s.woName.trim() }
					: { pemilik_nama: s.name.trim() }),
			},
		}).catch(() => null);
		setSending(false);
		if (!r || !r.ok) {
			setSubmitErr(r?.error ?? "Gagal mengirim. Cek koneksi lalu coba lagi.");
			return;
		}
		setCode(r.code);
		setDpUntil(new Date(r.expiresAt));
		try {
			localStorage.removeItem(LS);
		} catch {}
		go("done");
	};

	// ── Tombol bawah ───────────────────────────────────────────────────────
	let b = bar(s, {
		editing,
		offline,
		busy,
		durPrice,
		addSum,
		addErr,
		sending,
		otpOk: otp.state === "ok",
	});
	if (
		s.screen === "otp" &&
		otp.mode === "email" &&
		otp.state !== "ok" &&
		!offline
	)
		b = { show: true, on: false, label: "Masukkan kode dulu" };
	if (s.screen === "otp" && otp.mode === "wa" && otp.state === "expired")
		b = { show: true, on: false, label: "Kirim kode baru dulu" };

	const barGo = () => {
		if (s.screen === "review") return void submit();
		if (s.screen === "contact") {
			set({ wa: waFmt(dig(s.wa)) });
			if (!verifiedNow && !editing) return void startVerify();
			if (!verifiedNow && editing) return void startVerify();
		}
		if (s.screen === "otp" && otp.state !== "ok") {
			if (otp.waUrl) window.open(otp.waUrl, "tetra-wa", "noopener");
			return;
		}
		next();
	};

	const touch = (k: string) => {
		setTouched((t) => ({ ...t, [k]: 1 }));
		if (k === "wa" && dig(s.wa)) set({ wa: waFmt(dig(s.wa)) });
	};

	const onEnter = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key !== "Enter") return;
		e.preventDefault();
		const fd = e.currentTarget.dataset.field;
		const nx = fd
			? ({ name: "wa", wa: "email", email: "ig" } as Record<string, string>)[fd]
			: undefined;
		if (fd) touch(fd);
		if (nx) {
			const el = document.querySelector<HTMLInputElement>(
				`.bk [data-field="${nx}"]`,
			);
			if (el) {
				setTimeout(() => el.focus(), 30);
				return;
			}
		}
		if (b.show && b.on) barGo();
		else touch(s.screen);
	};

	const editTo = (screen: Screen) => {
		setEditing(true);
		go(screen, -1);
	};

	const pkgBase = pk
		? `${pk.c.name} · ${s.dur} jam${s.units > 1 ? ` · ${s.units} booth` : ""}`
		: "—";
	const pkgLine = pk && hasFmt && fmtTxt ? `${pkgBase} · ${fmtTxt}` : pkgBase;
	const bdLine = s.backdrop
		? s.backdrop === "tetra"
			? `Kain Tetra · ${bdShow ?? "warna belum dipilih"}`
			: (BACKDROPS.find((x) => x.k === s.backdrop)?.label ?? "")
		: "—";
	const addLine = adds
		.filter((a) => chosenIds.has(a.id))
		.map((a) => a.c.name + ((s.adds[a.id] ?? 0) > 1 ? ` ×${s.adds[a.id]}` : ""))
		.join(", ");

	/** Link WA admin; tiap paragraf = baris-baris, yang kosong/false dibuang. */
	const waAdmin = (paras: Array<Array<string | null | false | undefined>>) =>
		p.adminWa
			? `https://wa.me/${p.adminWa}?text=${encodeURIComponent(
					paras
						.map((ls) => ls.filter(Boolean).join("\n"))
						.filter(Boolean)
						.join("\n\n"),
				)}`
			: null;
	const tglLine =
		s.date &&
		`Tanggal: ${dateLong} ${s.date.y}${s.time && s.time !== "unsure" ? `, mulai ${s.time}` : ""}`;

	return {
		s,
		set,
		pick,
		dir,
		editing,
		events: EVENTS,
		ev,
		today: p.today,
		monthName: (m: number) => MONTHS[m],
		isPast,
		isFull,
		pickDate,
		calReady: !!full[monthKey],
		calFailed: !!calFail[monthKey],
		heroCal,
		setHeroCal,
		dateLong,
		dShort,
		lunasStr,
		/** Rincian checkout (v5.4): angka per baris = angka yang dijumlah ke total. */
		pkgSum: durPrice !== null ? durPrice * s.units : 0,
		addTotal: addSum,
		chosenAdds: adds
			.filter((a) => chosenIds.has(a.id))
			.map((a) => ({
				id: a.id,
				name: a.c.name,
				icon: a.c.icon,
				tint: a.c.tint,
				qty: s.adds[a.id] ?? 0,
				unit: a.c.unit,
				sub: (s.adds[a.id] ?? 0) * a.price,
			})),
		dpUntilStr: dpUntil
			? `${DAY3[dpUntil.getDay()]}, ${dpUntil.getDate()} ${MON3[dpUntil.getMonth()]} ${dpUntil.getFullYear()}`
			: "",
		busy,
		manual,
		setManual,
		mH: mT[0],
		mM: mT[1],
		setMT: (h: number, m: number) => setMTState([h, m]),
		onEnter,
		mapsSearch: mapsQ([s.venue, s.city].filter(Boolean).join(" ") || "venue"),
		mapsIn,
		onMapsIn: (val: string) => {
			if (isMaps(val)) {
				set({ mapsUrl: val.trim() });
				setMapsIn("");
			} else setMapsIn(val);
		},
		mapsErr: !!(mapsIn && mapsIn.trim().length > 6 && !isMaps(mapsIn)),
		loadingPkgs: false,
		pkgs,
		recLabel: rec[1],
		recCat: rec[0],
		pickPkg: (cat: string) => pick(pkgPatch(cat, s), false),
		/** Lembar varian (v5.2): paket + durasi + jumlah booth sekaligus, lalu lanjut. */
		choosePkg: (cat: string, dur: number | null, units: number) =>
			pick(
				cat === "guest_cam"
					? pkgPatch(cat, s)
					: { ...pkgPatch(cat, s), dur, units },
			),
		pk,
		hasFmt,
		/** Mingle: tambahan harga ukuran Polaroid ("Rp500.000"), selain itu null. */
		polaroidExtra: s.pkg === "mingle" && layoutPol ? rp(layoutPol.price) : null,
		rp,
		fmtOp: (k: Fmt) => (s.fmt && s.fmt !== "later" && s.fmt !== k ? 0.4 : 1),
		pv,
		pvKey,
		bumpCls: mounted ? "bump" : "",
		/** Datang dari link terisi bot: pembuka cukup satu tombol "Lanjutkan booking". */
		fromLink: !!p.link,
		linkGap: firstGap(s, hasFmt),
		pvTitleFmt: pvAlt ?? pfmt,
		setPvAlt,
		adds,
		addOpen,
		setAddOpen,
		addFocus,
		setAddFocus,
		setAdd: (id: string, n: number) => {
			const patch = pickAddon(p.addons, (r) => s.adds[r] ?? 0, id, n, {
				category: s.pkg,
				frame: frameDb,
				city: s.city,
			});
			setS((x) => ({ ...x, adds: { ...x.adds, ...patch } }));
		},
		touched,
		touch,
		v,
		verifiedNow,
		verifyErr,
		otp,
		onEmailCode,
		resend: () => (otp.mode === "email" ? toEmail() : startVerify(true)),
		editWa: () => go("contact", -1),
		toEmail,
		dashTitle: s.title || "Booking kamu",
		dashCountdown:
			s.date && !s.date.full
				? `${Math.round((new Date(s.date.y, s.date.m, s.date.d).getTime() - new Date(p.today.y, p.today.m, p.today.d).getTime()) / 864e5)} hari lagi`
				: "H-?",
		pkgLine,
		pkgBase,
		fmtTxt,
		bdLine,
		addLine,
		editTo,
		total,
		totalShown: rp(shown || total),
		gross,
		promoRes,
		promoOff,
		applyPromo,
		dpStr: rp(dp),
		dp,
		submitErr,
		bar: b,
		barGo,
		back,
		offline,
		resume,
		setResume,
		code,
		first,
		go,
		adminWa: p.adminWa,
		askAdmin: waAdmin([
			[
				"Halo Tetra, saya mau tanya soal booking photobooth.",
				ev && `Acara: ${ev.label}`,
				tglLine,
				s.city.trim() && `Kota: ${s.city.trim()}`,
				pk && `Paket: ${pk.c.name}${s.dur ? ` ${s.dur} jam` : ""}`,
			],
			["Pertanyaan saya: "],
		]),
		/** Klien belum siap isi data/verifikasi: semua pilihannya dikirim ke WA admin (DR-091 §6 "Kirim rincian"). */
		kirimRincian: waAdmin([
			[
				"Halo Tetra, saya mau kirim rincian booking dari web booking.tetraphoto.com:",
			],
			[
				s.name.trim() && `Nama: ${s.name.trim()}`,
				ev && `Acara: ${ev.label}`,
				tglLine,
				(s.venue.trim() || s.city.trim()) &&
					`Lokasi: ${[s.venue.trim(), s.city.trim()].filter(Boolean).join(", ")}`,
				s.mapsUrl && `Maps: ${s.mapsUrl}`,
				pk && `Paket: ${pkgLine}`,
				s.backdrop && `Backdrop: ${bdLine}`,
				pk && `Tambahan: ${addLine || "tidak ada"}`,
				s.title.trim() && `Nama di cetakan: ${s.title.trim()}`,
				pk &&
					`Perkiraan total: ${rp(total)}${promoOff > 0 ? ` (sudah termasuk promo ${s.promo})` : ""}`,
			],
			["Mohon dibantu cek jadwal dan lanjutkan bookingnya, ya."],
		]),
		lapor,
		templates: p.templates ?? [],
		router,
		flash,
		setFlash,
	};
}

/** Angka total di-tween 280ms ease-out cubic (mati saat reduced-motion). */
function useTween(to: number): number {
	const [v, setV] = useState(to);
	const from = useRef(to);
	useEffect(() => {
		const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (rm || !from.current) {
			from.current = to;
			setV(to);
			return;
		}
		const a = from.current;
		const t0 = performance.now();
		let raf = 0;
		const f = (now: number) => {
			const k = Math.min(1, (now - t0) / 280);
			const cur = Math.round(a + (to - a) * (1 - (1 - k) ** 3));
			from.current = cur;
			setV(cur);
			if (k < 1) raf = requestAnimationFrame(f);
		};
		raf = requestAnimationFrame(f);
		return () => cancelAnimationFrame(raf);
	}, [to]);
	return v;
}
