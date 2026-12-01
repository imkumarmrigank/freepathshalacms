"use client";
import { InlineResult } from "@/components/form";
import { useActionState } from "react";
import { setCurrentSession } from "../actions";

export default function MakeCurrent({ id }: { id: number }) {
  const [state, action] = useActionState(setCurrentSession, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-ghost btn-sm" type="submit">
        Make current
      </button>
      <InlineResult state={state} />
    </form>
  );
}
