"use client";

import React from "react";

export const RANKR_BACKDROP_GRADIENT =
  "radial-gradient(circle at 18% 12%, rgba(45, 90, 63, 0.34) 0%, transparent 48%), radial-gradient(circle at 82% 85%, rgba(107, 45, 139, 0.24) 0%, transparent 48%), linear-gradient(160deg, #0d1210 0%, #131917 55%, #11131a 100%)";

export function fmtGd15(v: number | null): string {
  if (v === null) return "—";
  return `${v >= 0 ? "+" : ""}${Math.round(v).toLocaleString()}`;
}

export function fmtPct(v: number | null): string {
  if (v === null) return "—";
  return `${Math.round(v)}%`;
}

export function SubbedOutStamp({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const textCls =
    size === "lg"
      ? "text-[42px] px-7 py-2 border-[3px] tracking-[0.2em] -rotate-[18deg]"
      : size === "sm"
      ? "text-[14px] px-2.5 py-1 border-2 tracking-[0.12em] -rotate-[24deg]"
      : "text-[18px] px-3.5 py-1 border-2 tracking-[0.16em] -rotate-[16deg]";
  return (
    <div
      aria-label="Subbed Out"
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden bg-black/35"
    >
      <span
        className={`rounded bg-black/85 border-white/60 font-black uppercase text-[#f0ede0] shadow-[0_6px_22px_rgba(0,0,0,0.9)] whitespace-nowrap ${textCls}`}
      >
        Subbed Out
      </span>
    </div>
  );
}

export function OverlayBar({
  label,
  icon,
  leftDisplay,
  rightDisplay,
  leftVal,
  rightVal,
  leftMutedColor,
  rightMutedColor,
  higherIsBetter = true,
  neutral = false,
  minDelta = 0,
  redOnLoss = false,
  large = false,
}: {
  label: string;
  icon?: React.ReactNode;
  leftDisplay: string;
  rightDisplay: string;
  leftVal: number | null;
  rightVal: number | null;
  leftMutedColor?: string;
  rightMutedColor?: string;
  higherIsBetter?: boolean;
  neutral?: boolean;
  minDelta?: number;
  redOnLoss?: boolean;
  large?: boolean;
}) {
  const hasBoth = leftVal !== null && rightVal !== null;
  const meetsDelta = hasBoth && Math.abs(leftVal - rightVal) >= minDelta;
  const leftBetter =
    !neutral &&
    meetsDelta &&
    leftVal !== rightVal &&
    (higherIsBetter ? leftVal > rightVal : leftVal < rightVal);
  const rightBetter =
    !neutral &&
    meetsDelta &&
    leftVal !== rightVal &&
    (higherIsBetter ? rightVal > leftVal : rightVal < leftVal);

  let leftPct = 50;
  if (hasBoth) {
    const absA = Math.abs(leftVal);
    const absB = Math.abs(rightVal);
    if (leftVal >= 0 && rightVal >= 0 && absA + absB > 0) {
      leftPct = Math.min(82, Math.max(18, (leftVal / (leftVal + rightVal)) * 100));
    } else if (leftVal !== rightVal) {
      const span = Math.max(absA, absB, 1);
      leftPct = Math.min(
        82,
        Math.max(18, 50 + ((leftVal - rightVal) / (2 * span)) * 40)
      );
    }
  }

  return (
    <div className={large ? "space-y-2.5" : "space-y-1.5"}>
      <div
        className={`grid grid-cols-[1fr_auto_1fr] items-center gap-3 leading-none ${
          large ? "text-[30px]" : "text-[21px]"
        }`}
      >
        <span
          style={
            !leftBetter && !(redOnLoss && rightBetter) && leftMutedColor
              ? { color: leftMutedColor }
              : undefined
          }
          className={`font-black tabular-nums inline-flex items-center gap-1.5 whitespace-nowrap ${
            leftBetter
              ? "text-[#7cd438]"
              : redOnLoss && rightBetter
              ? "text-[#f87171]"
              : "text-[#f0ede0]"
          }`}
        >
          <span>{leftDisplay}</span>
          {leftBetter && (
            <span
              className={`${large ? "text-[18px]" : "text-[13px]"} text-[#7cd438]`}
              aria-hidden="true"
            >
              ◀
            </span>
          )}
        </span>
        <span
          className={`inline-flex items-center justify-center gap-1.5 font-extrabold uppercase tracking-wider text-[#b8bab0] whitespace-nowrap ${
            large ? "text-[18px]" : "text-[14px]"
          }`}
        >
          {icon}
          <span>{label}</span>
        </span>
        <span
          style={
            !rightBetter && !(redOnLoss && leftBetter) && rightMutedColor
              ? { color: rightMutedColor }
              : undefined
          }
          className={`font-black tabular-nums inline-flex items-center justify-end gap-1.5 whitespace-nowrap ${
            rightBetter
              ? "text-[#7cd438]"
              : redOnLoss && leftBetter
              ? "text-[#f87171]"
              : "text-[#f0ede0]"
          }`}
        >
          {rightBetter && (
            <span
              className={`${large ? "text-[18px]" : "text-[13px]"} text-[#7cd438]`}
              aria-hidden="true"
            >
              ▶
            </span>
          )}
          <span>{rightDisplay}</span>
        </span>
      </div>
      <div
        className={`${
          large ? "h-4" : "h-2.5"
        } w-full rounded-full overflow-hidden bg-black/65 flex border-2 border-white/15`}
      >
        <div
          style={{
            width: `${leftPct}%`,
            backgroundColor: "#3b82f6",
            opacity: leftBetter ? 0.95 : neutral || !meetsDelta ? 0.72 : 0.55,
          }}
        />
        <div
          style={{
            width: `${100 - leftPct}%`,
            backgroundColor: "#ef4444",
            opacity: rightBetter ? 0.95 : neutral || !meetsDelta ? 0.72 : 0.55,
          }}
        />
      </div>
    </div>
  );
}
