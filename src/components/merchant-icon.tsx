"use client";

import Image from "next/image";
import {
  CategoryIcon,
  resolveCategoryIcon,
} from "@/components/category-icon";
import { resolveMerchantLogo } from "@/lib/merchant-logos";
import { cn } from "@/lib/utils";

type MerchantIconProps = {
  name: string;
  /** Category Lucide icon key when no merchant logo matches. */
  fallbackIcon?: string;
  color?: string;
  size?: number;
  className?: string;
};

/**
 * Company logo for a bill/merchant when we have a bundled asset; otherwise
 * the same round CategoryIcon used elsewhere.
 */
export function MerchantIcon({
  name,
  fallbackIcon = "receipt",
  color,
  size = 16,
  className,
}: MerchantIconProps) {
  const logo = resolveMerchantLogo(name);
  const box = size + 16;

  if (!logo) {
    return (
      <CategoryIcon
        icon={resolveCategoryIcon(fallbackIcon, name)}
        color={color}
        size={size}
        className={className}
      />
    );
  }

  const isSvg = logo.src.endsWith(".svg");
  // Fill most of the circle so brand marks stay readable at list sizes.
  const imgSize = Math.max(14, Math.round(box * 0.72));

  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-white shadow-sm",
        className,
      )}
      style={{ width: box, height: box }}
      title={logo.label}
    >
      <Image
        src={logo.src}
        alt=""
        width={imgSize}
        height={imgSize}
        className="object-contain"
        unoptimized={isSvg}
        aria-hidden
      />
    </span>
  );
}
