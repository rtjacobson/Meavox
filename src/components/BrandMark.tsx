/**
 * The Meavox emblem. The logo file is a padded square (emblem on top, wordmark below);
 * this tile crops to just the emblem so it stays sharp at header size.
 * To swap the logo, replace public/meavox-logo.jpg and adjust the crop.
 */
export default function BrandMark() {
  return (
    <span className="relative block h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/meavox-logo.jpg"
        alt=""
        width={2048}
        height={2048}
        className="absolute max-w-none"
        style={{ width: "208.33%", left: "-54.17%", top: "-35.4%" }}
      />
    </span>
  );
}
