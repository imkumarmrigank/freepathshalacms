"use client";
import { createContext, useContext } from "react";
import { recoveryDetail } from "@/lib/recovery-label";
import type { RecoveredIndex } from "@/lib/recovered";

const Ctx = createContext<RecoveredIndex>({ byId: {}, idByNo: {} });

export function RecoveredProvider({ value, children }:
  { value: RecoveredIndex; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * A badge after a child's name: they were off the roll and are back on it.
 * Give it the student's id or enrolment number; it shows nothing for a child
 * who never left.
 */
export default function RecoveredMark({ id, no }:
  { id?: number | string | null; no?: string | null }) {
  const { byId, idByNo } = useContext(Ctx);
  const key = id != null ? String(id) : no ? idByNo[no] : undefined;
  const r = key ? byId[key] : undefined;
  if (!r) return null;
  const detail = recoveryDetail(r);
  return (
    <span title={`Recovered: ${detail}`} aria-label={`Recovered: ${detail}`}
      className="ml-1.5 inline-flex h-[20px] items-center whitespace-nowrap rounded-[6px]
        border border-[#a7dbb8] bg-[#e9f7ee] px-1.5 align-middle text-[10.5px]
        font-semibold leading-none text-[#1d6b3a]">
      Recovered
    </span>
  );
}
