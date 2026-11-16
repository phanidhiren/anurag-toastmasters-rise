import { createFileRoute } from "@tanstack/react-router";
import { FeedbackPage } from "@/screens/pages/Feedback";

export const Route = createFileRoute("/_app/feedback")({
  head: () => ({
    meta: [{ title: "Feedback · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: FeedbackPage,
});
