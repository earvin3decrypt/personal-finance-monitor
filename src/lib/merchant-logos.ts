/**
 * Bundled merchant logos for bills. Matched against the bill name only —
 * nothing is fetched from the network.
 *
 * Order matters: more specific patterns first (e.g. Apple Music before Apple).
 */
export type MerchantLogo = {
  pattern: RegExp;
  src: string;
  label: string;
};

export const MERCHANT_LOGOS: MerchantLogo[] = [
  {
    pattern: /apple\s*music/i,
    src: "/logos/merchants/applemusic.svg",
    label: "Apple Music",
  },
  {
    pattern: /\bapple\b/i,
    src: "/logos/merchants/apple.svg",
    label: "Apple",
  },
  {
    pattern: /bouygues/i,
    src: "/logos/merchants/bouygues.svg",
    label: "Bouygues Telecom",
  },
  {
    pattern: /\bsosh\b/i,
    src: "/logos/merchants/sosh-wordmark.svg",
    label: "Sosh",
  },
  {
    pattern: /bourso/i,
    src: "/logos/merchants/boursobank.png",
    label: "BoursoBank",
  },
  {
    pattern: /\bcursor\b/i,
    src: "/logos/merchants/cursor.svg",
    label: "Cursor",
  },
  {
    pattern: /netflix/i,
    src: "/logos/merchants/netflix.svg",
    label: "Netflix",
  },
  {
    pattern: /spotify/i,
    src: "/logos/merchants/spotify.svg",
    label: "Spotify",
  },
  {
    pattern: /\borange\b/i,
    src: "/logos/merchants/orange.svg",
    label: "Orange",
  },
  {
    pattern: /\bfreebox\b|\bfree\b/i,
    src: "/logos/merchants/free.svg",
    label: "Free",
  },
  {
    pattern: /\bsfr\b/i,
    src: "/logos/merchants/sfr.svg",
    label: "SFR",
  },
  {
    pattern: /\bedf\b/i,
    src: "/logos/merchants/edf.svg",
    label: "EDF",
  },
  {
    pattern: /\bengie\b/i,
    src: "/logos/merchants/engie.svg",
    label: "Engie",
  },
];

export function resolveMerchantLogo(
  name: string,
): { src: string; label: string } | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  for (const entry of MERCHANT_LOGOS) {
    if (entry.pattern.test(trimmed)) {
      return { src: entry.src, label: entry.label };
    }
  }
  return null;
}
