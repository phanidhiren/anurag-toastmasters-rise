import { createFileRoute } from "@tanstack/react-router";
import { DcpPage } from "@/screens/pages/Dcp";

export const Route = createFileRoute("/_app/dcp")({
  head: () => ({
    meta: [{ title: "DCP tracker · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: DcpPage,
});
