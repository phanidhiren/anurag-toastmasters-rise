import { createFileRoute } from "@tanstack/react-router";
import { SubmitPage } from "@/screens/pages/Submit";

export const Route = createFileRoute("/_app/submit")({
  head: () => ({
    meta: [{ title: "Send an update · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: SubmitPage,
});
