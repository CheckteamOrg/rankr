"use client";

import React, { useCallback, useState } from "react";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical, X } from "lucide-react";

interface DragPillMeta {
  title: string;
  fromSlot: number | null;
}

interface ShareableLeaderboardPickerProps {
  shareableCardKeys: (string | null)[];
  selectedCount: number;
  availableCards: { title: string }[];
  onPlacePillInSlot: (
    title: string,
    targetSlot: number,
    fromSlot: number | null
  ) => void;
  onRemovePillFromSlot: (slotIdx: number) => void;
  onAddPillToFirstEmpty: (title: string) => void;
}

function DraggableSlotPill({
  title,
  slotIdx,
}: {
  title: string;
  slotIdx: number;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `slot-pill:${slotIdx}:${title}`,
    data: { title, fromSlot: slotIdx } satisfies DragPillMeta,
  });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      title="Drag to swap slots or drag out to remove"
      className={`flex items-center gap-1 min-w-0 flex-1 py-0.5 text-[10px] font-bold text-[#f0ede0] cursor-grab active:cursor-grabbing touch-none select-none ${
        isDragging ? "opacity-30" : "opacity-100"
      }`}
    >
      <GripVertical className="w-3 h-3 text-[#8c9288] shrink-0" />
      <span className="truncate">{title}</span>
    </div>
  );
}

function DroppableSlot({
  slotIdx,
  slotKey,
  onRemove,
}: {
  slotIdx: number;
  slotKey: string | null;
  onRemove: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `slot:${slotIdx}`,
    data: { type: "slot", slotIdx },
  });

  return (
    <div
      ref={setNodeRef}
      className={`min-h-[34px] rounded border flex items-center justify-between gap-1 px-1.5 py-1 transition ${
        isOver
          ? "border-[#f0c020] bg-[#f0c020]/15"
          : slotKey
          ? "border-[#c89b3c]/60 bg-[#1b221e]"
          : "border-dashed border-white/20 bg-black/30"
      }`}
    >
      {slotKey ? (
        <>
          <DraggableSlotPill title={slotKey} slotIdx={slotIdx} />
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            title="Remove from slot"
            aria-label={`Remove ${slotKey} from slot ${slotIdx + 1}`}
            className="text-[#a6a89e] hover:text-[#ff857a] shrink-0 cursor-pointer p-0.5"
          >
            <X className="w-3 h-3" />
          </button>
        </>
      ) : (
        <span className="text-[9px] text-[#7c8078] mx-auto select-none">
          Slot {slotIdx + 1}
        </span>
      )}
    </div>
  );
}

function DraggableTrayPill({
  title,
  onClick,
}: {
  title: string;
  onClick: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `tray-pill:${title}`,
    data: { title, fromSlot: null } satisfies DragPillMeta,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={onClick}
      title="Drag into a 2×3 slot, or tap to fill next empty slot"
      className={`xp-btn text-[10px] px-2 py-1 cursor-grab active:cursor-grabbing touch-none select-none transition-opacity ${
        isDragging ? "opacity-30" : "opacity-100"
      }`}
    >
      {title}
    </button>
  );
}

function DroppableTray({
  isDraggingFromSlot,
  availableCards,
  onAddPillToFirstEmpty,
}: {
  isDraggingFromSlot: boolean;
  availableCards: { title: string }[];
  onAddPillToFirstEmpty: (title: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: "tray",
    data: { type: "tray" },
  });

  return (
    <div ref={setNodeRef} className="space-y-1.5 flex-1 min-w-0">
      <div className="text-[10px] font-bold uppercase tracking-wider text-[#c7c5b8]">
        Available Stat Cards - Drag or Tap
      </div>
      <div
        className={`flex flex-wrap gap-1.5 p-2 rounded border min-h-[58px] items-start content-start transition ${
          isOver && isDraggingFromSlot
            ? "border-[#f0c020] bg-[#f0c020]/10"
            : "border-white/10 bg-black/25"
        }`}
      >
        {availableCards.length > 0 ? (
          availableCards.map((card) => (
            <DraggableTrayPill
              key={card.title}
              title={card.title}
              onClick={() => onAddPillToFirstEmpty(card.title)}
            />
          ))
        ) : (
          <span className="text-[10px] text-[#7c8078] italic">
            All available stats placed — drag a slot pill here to remove it.
          </span>
        )}
      </div>
    </div>
  );
}

export function ShareableLeaderboardPicker({
  shareableCardKeys,
  selectedCount,
  availableCards,
  onPlacePillInSlot,
  onRemovePillFromSlot,
  onAddPillToFirstEmpty,
}: ShareableLeaderboardPickerProps) {
  const [activePill, setActivePill] = useState<DragPillMeta | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const collisionDetection: CollisionDetection = useCallback((args) => {
    const pointerHits = pointerWithin(args);
    if (pointerHits.length > 0) return pointerHits;
    return closestCenter(args);
  }, []);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as DragPillMeta | undefined;
    if (data?.title) {
      setActivePill(data);
    }
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const data = event.active.data.current as DragPillMeta | undefined;
      const overData = event.over?.data.current as
        | { type: "slot"; slotIdx: number }
        | { type: "tray" }
        | undefined;

      setActivePill(null);
      if (!data || !overData) return;

      if (overData.type === "slot") {
        onPlacePillInSlot(data.title, overData.slotIdx, data.fromSlot);
      } else if (overData.type === "tray" && data.fromSlot !== null) {
        onRemovePillFromSlot(data.fromSlot);
      }
    },
    [onPlacePillInSlot, onRemovePillFromSlot]
  );

  const handleDragCancel = useCallback(() => {
    setActivePill(null);
  }, []);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="flex flex-col sm:flex-row gap-4 flex-1 min-w-0">
        <div className="space-y-1.5 shrink-0 sm:w-[270px]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#c7c5b8]">
            Shareable 2×3 Layout (
            <strong className="text-[#f0c020]">{selectedCount}/6</strong>)
          </div>
          <div className="grid grid-cols-2 gap-1.5 bg-black/35 p-2 rounded border border-white/10">
            {shareableCardKeys.map((slotKey, slotIdx) => (
              <DroppableSlot
                key={slotIdx}
                slotIdx={slotIdx}
                slotKey={slotKey}
                onRemove={() => onRemovePillFromSlot(slotIdx)}
              />
            ))}
          </div>
        </div>

        <DroppableTray
          isDraggingFromSlot={activePill !== null && activePill.fromSlot !== null}
          availableCards={availableCards}
          onAddPillToFirstEmpty={onAddPillToFirstEmpty}
        />
      </div>

      <DragOverlay dropAnimation={null}>
        {activePill ? (
          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#f0c020] bg-[#1b221e] text-[10px] font-bold text-[#f0ede0] shadow-xl cursor-grabbing select-none">
            <GripVertical className="w-3 h-3 text-[#f0c020] shrink-0" />
            <span>{activePill.title}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
