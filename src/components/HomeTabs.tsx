"use client";

import { useState } from "react";
import { Heart, MapPin } from "lucide-react";
import NearbyRestaurants from "./NearbyRestaurants";
import SavedList from "./SavedList";

const TABS = [
  { value: "nearby", label: "Nearby", Icon: MapPin },
  { value: "saved", label: "Saved", Icon: Heart },
] as const;

/** Home screen switch between finding a restaurant and going back to a saved one. */
export default function HomeTabs() {
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("nearby");
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Restaurant list" className="grid grid-cols-2 gap-2">
        {TABS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-full border-2 px-3 text-base font-bold active:scale-[0.98] ${
              tab === value ? "border-navy bg-navy text-gold" : "border-navy/30 bg-white text-navy"
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      {/* Kept mounted so search results survive a look at Saved. */}
      <div hidden={tab !== "nearby"}>
        <NearbyRestaurants />
      </div>
      {tab === "saved" && <SavedList />}
    </div>
  );
}
