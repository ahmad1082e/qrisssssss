import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

interface FalyzxIconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

/**
 * Modern geometric FALYZX "F" icon symbol.
 * High-precision vector paths matching brand specifications.
 */
export function FalyzxIcon({ size = 28, className, ...props }: FalyzxIconProps) {
  return (
    <svg
      viewBox="0 0 1024 1024"
      width={size}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      {...props}
    >
      {/* Background Badge: dark navy with subtle border for contrast on light backgrounds */}
      <rect width="1024" height="1024" rx="220" fill="#0A0F1D" />
      <rect width="1020" height="1020" x="2" y="2" rx="218" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
      {/* Top Wing (Pure White) */}
      <path
        d="M420 296 L764 296 L684 412 L388 412 L264 520 C280 435 340 310 420 296 Z"
        fill="#FFFFFF"
      />
      {/* Facet / Inner Shadow (Deep Royal Blue) */}
      <path
        d="M264 520 L388 412 L452 426 L348 584 Z"
        fill="#0048CE"
      />
      {/* Lower Bar & Slanted Stem (Electric Blue) */}
      <path
        d="M410 478 L700 478 C715 478 722 488 720 502 C716 525 700 558 676 558 L460 558 L374 728 L280 728 L348 584 L410 478 Z"
        fill="#007BFF"
      />
    </svg>
  );
}

interface FalyzxBrandProps {
  iconSize?: number;
  className?: string;
  showBadge?: boolean;
  badgeText?: string;
}

/**
 * Standard FALYZX GATEWAY brand header with icon and typography.
 */
export function FalyzxBrand({
  iconSize = 30,
  className,
  showBadge = true,
  badgeText = "GATEWAY",
}: FalyzxBrandProps) {
  return (
    <div className={cn("flex items-center gap-2.5 group select-none", className)}>
      <FalyzxIcon size={iconSize} className="transition-transform group-hover:scale-105 shadow-sm rounded-lg" />
      <div className="flex items-center gap-2">
        <span className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white font-mono">
          FALYZX
        </span>
        {showBadge && (
          <span className="px-1.5 py-0.5 text-[9px] font-bold tracking-wider rounded border border-blue-500/30 text-blue-600 dark:text-blue-400 bg-blue-500/10 uppercase">
            {badgeText}
          </span>
        )}
      </div>
    </div>
  );
}
