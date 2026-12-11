"use client";

import { Check, Loader2, Pencil, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import Link from "@/components/ui/intent-link";
import { toast } from "@/components/ui/toaster";
import { putuskanBotUpdate } from "@/lib/actions/bot-updates";
import { cn } from "@/lib/utils";

/** Tombol satu usulan dari chat klien: terapkan / jadikan cadangan / edit / abaikan. */
export function BotUpdateActions({
	id,
	projectId,
	langsung,
	pic,
}: {
	id: string;
	projectId: string;
	/** Bisa sekali klik; selain itu dibuka di Edit booking. */
	langsung: boolean;
	pic: boolean;
}) {
	const router = useRouter();
	const [pending, start] = useTransition();
	const edit = `/operations/${projectId}/edit?usulan=${id}`;
	const run = (action: "terapkan" | "cadangan" | "abaikan") =>
		start(async () => {
			const res = await putuskanBotUpdate(id, action, projectId);
			if (res.ok) toast.success(res.pesan);
			else if (res.editUrl) {
				toast.error(res.error);
				router.push(res.editUrl);
				return;
			} else toast.error(res.error);
			router.refresh();
		});
	return (
		<div className="mt-2 flex flex-wrap items-center gap-2">
			{langsung ? (
				<Button
					size="sm"
					className="rounded-full"
					disabled={pending}
					onClick={() => run("terapkan")}
				>
					{pending ? <Loader2 className="animate-spin" /> : <Check />}
					{pic ? "Ganti PIC utama" : "Terapkan"}
				</Button>
			) : (
				<Link
					href={edit}
					className={cn(buttonVariants({ size: "sm" }), "rounded-full")}
				>
					<Pencil /> Ubah di Edit booking
				</Link>
			)}
			{pic && langsung ? (
				<Button
					size="sm"
					variant="outline"
					className="rounded-full"
					disabled={pending}
					onClick={() => run("cadangan")}
				>
					<UserPlus /> Jadikan PIC cadangan
				</Button>
			) : null}
			<Button
				size="sm"
				variant="ghost"
				className="rounded-full text-muted-foreground"
				disabled={pending}
				onClick={() => run("abaikan")}
			>
				Abaikan
			</Button>
		</div>
	);
}
