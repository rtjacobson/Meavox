import { Suspense } from "react";
import HistoryAdmin from "@/components/HistoryAdmin";

export const metadata = { title: "Change history — Meavox" };

async function History({ searchParams }: { searchParams: PageProps<"/admin/history">["searchParams"] }) {
  const { restaurant } = await searchParams;
  return <HistoryAdmin restaurantId={typeof restaurant === "string" ? restaurant : undefined} />;
}

export default function HistoryPage(props: PageProps<"/admin/history">) {
  return (
    <Suspense fallback={<p className="py-20 text-center text-lg font-semibold text-navy/70">Loading…</p>}>
      <History searchParams={props.searchParams} />
    </Suspense>
  );
}
