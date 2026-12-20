import { Suspense } from "react";
import RestaurantMenu from "@/components/RestaurantMenu";

async function Menu({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RestaurantMenu id={id} />;
}

export default function RestaurantPage(props: PageProps<"/r/[id]">) {
  return (
    <Suspense fallback={<p className="py-20 text-center text-lg font-semibold text-navy/70">Loading menu…</p>}>
      <Menu params={props.params} />
    </Suspense>
  );
}
