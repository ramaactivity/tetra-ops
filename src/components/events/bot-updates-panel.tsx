import { MessageSquareText } from "lucide-react";
import { botLabel } from "@/lib/events/bot-updates";
import { loadBotUpdates } from "@/lib/events/bot-updates-server";
import { formatDateID } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { BotUpdateActions } from "./bot-update-actions";

const RIWAYAT_HARI = 14;

/**
 * "Info dari chat klien" di halaman event: usulan yang menunggu owner + satu
 * baris ringkas yang sudah diisi otomatis. Kosong → tidak tampil.
 */
export async function BotUpdatesPanel({
	eventId,
	projectId,
}: {
	eventId: string;
	projectId: string;
}) {
	const supabase = await createClient();
	const rows = await loadBotUpdates(supabase, eventId).catch((e) => {
		console.error("[bot-updates] panel:", e);
		return [];
	});
	const wait = rows.filter((r) => r.status === "menunggu");
	const since = Date.now() - RIWAYAT_HARI * 86400_000;
	const auto = rows.filter(
		(r) =>
			r.mode === "auto" &&
			r.status === "diterapkan" &&
			new Date(r.created_at).getTime() >= since,
	);
	if (!wait.length && !auto.length) return null;
	const autoLabels = [...new Set(auto.map((r) => botLabel(r.kolom)))];

	return (
		<section className="rounded-[16px] border border-border-subtle bg-card shadow-[var(--shadow-level-1)]">
			<div className="flex items-center gap-2 px-4 pt-3 pb-2">
				<MessageSquareText className="size-4 text-muted-foreground" />
				<h2 className="text-[14px] font-semibold">Info dari chat klien</h2>
				{wait.length ? (
					<span className="inline-flex h-6 items-center rounded-full bg-amber-100 px-2.5 text-[12px] font-semibold text-amber-800">
						{wait.length} perlu keputusan
					</span>
				) : null}
			</div>
			{wait.length ? (
				<ul className="divide-y divide-border-subtle border-t border-border-subtle">
					{wait.map((r) => (
						<li key={r.id} className="px-4 py-3">
							<p className="text-[13.5px]">
								<span className="font-semibold">{botLabel(r.kolom)}</span>{" "}
								{r.nilai_lama ? (
									<span className="text-muted-foreground">
										{r.nilai_lama} →{" "}
									</span>
								) : null}
								<span className="font-medium">{r.nilai_baru ?? r.nilai}</span>
							</p>
							{r.kutipan ? (
								<p className="mt-0.5 truncate text-[12.5px] italic text-muted-foreground">
									“{r.kutipan}”
								</p>
							) : null}
							{r.catatan ? (
								<p className="mt-0.5 text-[12.5px] text-amber-800">
									{r.catatan}
								</p>
							) : null}
							<BotUpdateActions
								id={r.id}
								projectId={projectId}
								langsung={r.langsung}
								pic={r.kolom === "pic"}
							/>
						</li>
					))}
				</ul>
			) : null}
			{auto.length ? (
				<p className="border-t border-border-subtle px-4 py-2.5 text-[12.5px] text-muted-foreground">
					Diisi otomatis: {autoLabels.join(", ")} · terakhir{" "}
					{formatDateID(auto[0].created_at)}
				</p>
			) : null}
		</section>
	);
}
