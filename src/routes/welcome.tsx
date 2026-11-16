import { createFileRoute } from "@tanstack/react-router";
import { WelcomePage } from "@/screens/pages/Welcome";

export const Route = createFileRoute("/welcome")({
  ssr: false,
  head: () => ({ meta: [{ title: "Welcome · ATM Rise" }, { name: "robots", content: "noindex" }] }),
  component: WelcomePage,
});
