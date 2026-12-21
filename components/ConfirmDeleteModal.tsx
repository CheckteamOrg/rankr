"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";

export interface ConfirmDeleteConfig {
  title: string;
  entityLabel: string;
  requiredName: string;
  isHighRiskActive?: boolean;
  activeWarningText?: string;
  summary: string;
  impacts: string[];
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
}

interface ConfirmDeleteModalProps {
  config: ConfirmDeleteConfig | null;
  onClose: () => void;
}

export function ConfirmDeleteModal({
  config,
  onClose,
}: ConfirmDeleteModalProps) {
  const [typed, setTyped] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTyped("");
    setSubmitting(false);
    if (config) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [config]);

  useEffect(() => {
    if (!config) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [config, submitting, onClose]);

  if (!config) return null;

  const targetName = config.requiredName.trim() || "DELETE";
  const isMatch = typed.trim().toLowerCase() === targetName.toLowerCase();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!config || !isMatch || submitting) return;
    setSubmitting(true);
    try {
      await config.onConfirm();
    } finally {
      setSubmitting(false);
      onClose();
    }
  }

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={config.title}
        className="xp-window w-full max-w-md shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="xp-titlebar">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-[#ff857a]" />
            <span>{config.title}</span>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="text-[#a6a89e] hover:text-white disabled:opacity-40"
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="xp-panel p-4 space-y-3 text-xs">
          {config.isHighRiskActive && (
            <div className="xp-inset border border-[#ff6b5e]/50 bg-[#ff4d3d]/15 px-3 py-2 flex items-start gap-2 text-[#ffb3ad]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#ff6b5e]" />
              <div className="font-bold">
                {config.activeWarningText ||
                  "WARNING: This targets ACTIVE data on the live site!"}
              </div>
            </div>
          )}

          <p className="text-[#e8e6dc] leading-relaxed">{config.summary}</p>

          {config.impacts.length > 0 && (
            <ul className="xp-inset p-2.5 space-y-1.5 text-[11px] text-[#c7c5b8] list-disc list-inside">
              {config.impacts.map((impact, idx) => (
                <li key={idx} className="leading-snug">
                  {impact}
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-1.5 pt-1">
            <label className="block text-[11px] text-[#a6a89e]">
              Type{" "}
              <span className="font-mono font-bold text-[#f0c020] bg-black/40 px-1.5 py-0.5 border border-white/10 select-all">
                {targetName}
              </span>{" "}
              to confirm deletion:
            </label>
            <input
              ref={inputRef}
              type="text"
              value={typed}
              disabled={submitting}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={targetName}
              autoComplete="off"
              className="w-full xp-inset px-2.5 py-1.5 text-xs font-mono text-[#e8e6dc] focus:outline-none focus:border-[#ff6b5e]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="xp-btn text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isMatch || submitting}
              className="xp-btn xp-btn-danger text-xs disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? "Deleting..."
                  : config.confirmLabel ?? `Delete ${config.entityLabel}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
