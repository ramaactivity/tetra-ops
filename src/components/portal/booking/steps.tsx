"use client";

/**
 * Isi tiap layar wizard booking v4 — dipakai HP & desktop (prototipe
 * "Langkah Booking.dc.html"). Bagian yang hanya tampil di HP dibungkus .only-m;
 * di desktop konten serupa ada di panel kiri (wizard.tsx).
 */
import { CityStep, DateStep, TypeStep } from "./steps-acara";
import { ContactStep, OtpStep, ReviewStep, TitleStep } from "./steps-data";
import {
	AddStep,
	BackdropStep,
	DurStep,
	FmtStep,
	PkgStep,
} from "./steps-paket";
import type { Ctx } from "./use-booking";

export { MonthCal } from "./steps-acara";
export { SizeStage } from "./steps-paket";

export function Steps({ x }: { x: Ctx }) {
	const s = x.s;
	switch (s.screen) {
		case "type":
			return <TypeStep x={x} />;
		case "date":
			return <DateStep x={x} />;
		case "city":
			return <CityStep x={x} />;
		case "pkg":
			return <PkgStep x={x} />;
		case "dur":
			return <DurStep x={x} />;
		case "fmt":
			return <FmtStep x={x} />;
		case "backdrop":
			return <BackdropStep x={x} />;
		case "add":
			return <AddStep x={x} />;
		case "title":
			return <TitleStep x={x} />;
		case "contact":
			return <ContactStep x={x} />;
		case "otp":
			return <OtpStep x={x} />;
		case "review":
			return <ReviewStep x={x} />;
		default:
			return null;
	}
}
