"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Copy, Heart } from "lucide-react";

const WALLETS = [
  { name: "Bitcoin (BTC)", address: "bc1qmz8t5ymvezfk40tu6hlcu2act569qnnzlmq07x" },
  { name: "Ethereum (ETH) · Aurora Network", address: "0x3E270CdEFa3406D55c27891b488e46F50D763816" },
  { name: "USDC · Avalanche C-Chain (AVAXC)", address: "0x3E270CdEFa3406D55c27891b488e46F50D763816" },
  { name: "XRP", address: "rPm6868ZNRxKeEbEFQsDv9ichL3JXqnHJe" },
  { name: "Litecoin (LTC) · LTC Network", address: "LdiqK6tUynUGM5MUF73ckVnjQn8mCiCetY" },
  { name: "Dogecoin (DOGE)", address: "DSpPPd1myQQkVKuexKpjHPEEn7Mvcya8L2" },
];

export default function TipJar() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy(name: string, address: string) {
    clearTimeout(timer.current);
    setFailed(null);
    try {
      await navigator.clipboard.writeText(address);
      setCopied(name);
      timer.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
      setFailed(name);
    }
  }

  return (
    <div className="mt-6 flex flex-col items-center gap-3">
      <a
        href="https://ko-fi.com/ryanjacobson"
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-14 w-full max-w-sm items-center justify-center gap-2 rounded-2xl bg-brand-gold px-5 text-lg font-extrabold text-brand-navy-dark"
      >
        <Heart className="h-5 w-5" aria-hidden />
        Tip with Cash (Ko-fi)
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="crypto-wallets"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 w-full max-w-sm items-center justify-center gap-2 rounded-2xl border-2 border-brand-gold px-5 text-lg font-bold text-white"
      >
        Tip with Crypto
        <ChevronDown className={`h-5 w-5 ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      <div id="crypto-wallets" hidden={!open} className="mt-3 w-full text-left">
        <p className="font-bold text-brand-gold">Please double-check the selected network before sending.</p>
        <ul className="mt-3 flex flex-col gap-3">
          {WALLETS.map(({ name, address }) => (
            <li key={name} className="rounded-2xl border border-white/25 bg-brand-navy p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-bold">{name}</h3>
                <button
                  type="button"
                  onClick={() => copy(name, address)}
                  aria-label={`Copy ${name} address`}
                  className="flex min-h-11 min-w-28 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-brand-gold px-3 font-bold text-brand-gold"
                >
                  {copied === name ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
                  {copied === name ? "Copied!" : "Copy"}
                </button>
              </div>
              <code className="mt-2 block select-all break-all font-mono text-sm text-white">{address}</code>
              {failed === name && (
                <p role="alert" className="mt-2 text-sm font-semibold text-brand-gold">
                  Couldn&apos;t copy. Press and hold the address to copy it.
                </p>
              )}
            </li>
          ))}
        </ul>
        <p role="status" className="sr-only">
          {copied ? `${copied} address copied` : ""}
        </p>
      </div>
    </div>
  );
}
