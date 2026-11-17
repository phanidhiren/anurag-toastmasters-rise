import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PastePage } from "@/screens/pages/staff/Paste";

export const Route = createFileRoute("/_app/paste")({
  validateSearch: z.object({
    meeting: z.coerce.number().int().positive().optional(),
    new: z.coerce.number().optional(),
    plan: z.coerce.number().int().positive().optional(),
  }),
  head: () => ({
    meta: [{ title: "Paste Box · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: function PasteRoute() {
    const search = Route.useSearch();
    const key = search.plan
      ? `p${search.plan}`
      : search.meeting
        ? `m${search.meeting}`
        : search.new
          ? "new"
          : "paste";
    return (
      <PastePage
        key={key}
        meeting={search.meeting ?? null}
        isNew={!!search.new}
        plan={search.plan ?? null}
      />
    );
  },
});
