import MenuView from "@/components/MenuView";
import { SAMPLE_MENU, SAMPLE_RESTAURANT } from "@/lib/sampleMenu";

export default function MenuPage() {
  return <MenuView restaurant={SAMPLE_RESTAURANT} items={SAMPLE_MENU} />;
}
