"use client";

import React from "react";
import { CheckCircle2 } from "lucide-react";

interface EditorStatusPillProps {
  feedbackText?: string | null;
  status: "draft" | "published" | null;
  detailText?: string | null;
  emptyText?: string | null;
}

export function EditorStatusPill({
  feedbackText,
  status,
  detailText,
  emptyText,
}: EditorStatusPillProps) {
  if (feedbackText) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-[#173b24] border border-[#3a804d] text-[#7cd438] rounded">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{feedbackText}</span>
      </span>
    );
  }

  if (status === "published") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-[#173b24]/80 border border-[#3a804d]/80 text-[#7cd438] rounded">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Published{detailText ? ` • ${detailText}` : ""}</span>
      </span>
    );
  }

  if (status === "draft") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-[#2b2312] border border-[#7a6226] text-[#f0c020] rounded">
        <span className="text-[10px] leading-none" aria-hidden="true">
          ●
        </span>
        <span>Draft saved{detailText ? ` • ${detailText}` : ""}</span>
      </span>
    );
  }

  if (emptyText) {
    return <span className="text-xs text-[#a6a89e]">{emptyText}</span>;
  }

  return null;
}
