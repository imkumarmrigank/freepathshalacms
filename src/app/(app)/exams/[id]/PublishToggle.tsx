"use client";
import { InlineResult } from "@/components/form";
import { useActionState } from "react";
import { setExamStatus } from "../actions";

export default function PublishToggle({ examId, status }: { examId: number; status: string }) {
  const [state, action] = useActionState(setExamStatus, null);
  const publishing = status !== "published";
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="exam_id" value={examId} />
      <input type="hidden" name="status" value={publishing ? "published" : "open"} />
      <button className={`btn btn-sm ${publishing ? "btn-primary" : "btn-ghost"}`} type="submit"
        >
        {publishing ? "Publish results" : "Reopen for editing"}
      </button>
      <InlineResult state={state} />
    </form>
  );
}
