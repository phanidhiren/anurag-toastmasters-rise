import { createFileRoute } from "@tanstack/react-router";
import { MeetingsPage } from "@/screens/pages/staff/Meetings";

export const Route = createFileRoute("/_app/meetings/")({
  head: () => ({
    meta: [{ title: "Meetings · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: MeetingsPage,
});
