"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/get-user";
import {
	abaikanCore,
	type DecideResult,
	terapkanCore,
} from "@/lib/events/bot-updates-server";
import { createClient } from "@/lib/supabase/server";

async function requireOwnerLevel() {
	const me = await getCurrentUser();
	if (!me) throw new Error("Unauthorized");
	if (me.profile.role !== "super_admin" && me.profile.role !== "owner")
		throw new Error("Forbidden — owner-level only");
	return me;
}

/** Tombol panel "Info baru dari chat klien" (halaman event & Booking Masuk). */
export async function putuskanBotUpdate(
	id: string,
	action: "terapkan" | "cadangan" | "abaikan",
	projectId: string,
): Promise<DecideResult> {
	const me = await requireOwnerLevel();
	const supabase = await createClient();
	const res =
		action === "abaikan"
			? await abaikanCore(supabase, id, me.profile.id)
			: await terapkanCore(supabase, id, me.profile.id, action);
	revalidatePath(`/operations/${projectId}`);
	revalidatePath("/operations/booking-masuk", "layout");
	return res;
}
