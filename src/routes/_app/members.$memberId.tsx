import { createFileRoute } from "@tanstack/react-router";
import { MemberDetailPage } from "@/screens/pages/staff/MemberDetail";

export const Route = createFileRoute("/_app/members/$memberId")({
  head: () => ({ meta: [{ title: "Member · ATM Rise" }, { name: "robots", content: "noindex" }] }),
  component: function MemberRoute() {
    const { memberId } = Route.useParams();
    return <MemberDetailPage key={memberId} memberId={Number(memberId)} />;
  },
});
