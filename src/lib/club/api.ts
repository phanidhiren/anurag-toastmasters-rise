import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getClaimOptions,
  getDcp,
  getLeaderboard,
  getMe,
  getMyFeedback,
  getMyProfile,
  getMyRoles,
  getMySubmissions,
  getNextSteps,
  getRules,
  saveGoal,
  saveMyRoles,
  sendFeedback,
  setPreview,
  submitClaim,
  submitUpdate,
} from "./api.functions";

/** Turns a server error into a sentence a member can read. */
export function errorText(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  if (/unauthori[sz]ed/i.test(msg)) return "Please sign in again.";
  try {
    // Zod errors arrive as a JSON list of issues.
    const issues = JSON.parse(msg) as { message?: string }[];
    if (Array.isArray(issues) && issues[0]?.message) return issues[0].message;
  } catch {
    /* not JSON */
  }
  return msg || "Something went wrong. Please try again.";
}

export const useMe = (enabled = true) =>
  useQuery({ queryKey: ["me"], queryFn: () => getMe(), enabled, staleTime: 30_000 });
export const useMyProfile = () =>
  useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
export const useNextSteps = () => useQuery({ queryKey: ["next"], queryFn: () => getNextSteps() });
export const useLeaderboard = (month: string) =>
  useQuery({
    queryKey: ["leaderboard", month],
    queryFn: () => getLeaderboard({ data: { month } }),
  });
export const useMyRoles = () => useQuery({ queryKey: ["roles"], queryFn: () => getMyRoles() });
export const useMySubmissions = () =>
  useQuery({ queryKey: ["submissions"], queryFn: () => getMySubmissions() });
export const useMyFeedback = () =>
  useQuery({ queryKey: ["feedback"], queryFn: () => getMyFeedback() });
export const useRules = () =>
  useQuery({ queryKey: ["rules"], queryFn: () => getRules(), staleTime: 300_000 });
export const useDcp = () => useQuery({ queryKey: ["dcp"], queryFn: () => getDcp() });
export const useClaimOptions = (enabled: boolean) =>
  useQuery({ queryKey: ["claim-options"], queryFn: () => getClaimOptions(), enabled });

/** A mutation that shows a toast and refreshes the given queries. */
function useAction<I, O extends { summary?: string }>(
  fn: (input: I) => Promise<O>,
  refresh: string[],
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      if (r.summary) toast.success(r.summary);
      for (const key of refresh) qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
}

type GoalInput = Parameters<typeof saveGoal>[0]["data"];
type RolesInput = Parameters<typeof saveMyRoles>[0]["data"];
type UpdateInput = Parameters<typeof submitUpdate>[0]["data"];
type FeedbackInput = Parameters<typeof sendFeedback>[0]["data"];

export const useSaveGoal = () =>
  useAction((data: GoalInput) => saveGoal({ data }), ["profile", "next"]);
export const useSaveMyRoles = () =>
  useAction((data: RolesInput) => saveMyRoles({ data }), ["roles", "next"]);
export const useSubmitUpdate = () =>
  useAction((data: UpdateInput) => submitUpdate({ data }), ["submissions", "next"]);
export const useSendFeedback = () =>
  useAction((data: FeedbackInput) => sendFeedback({ data }), ["feedback"]);
export const useSubmitClaim = () =>
  useAction(
    async (data: { memberId: number }) => ({
      ...(await submitClaim({ data })),
      summary: "Request sent to the VP-Ed team",
    }),
    ["me"],
  );
export const useSetPreview = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => setPreview({ data: { on } }),
    onSuccess: (_r, on) => {
      qc.invalidateQueries();
      toast.success(on ? "Now previewing as a member" : "Back to your full view");
    },
    onError: (e) => toast.error(errorText(e)),
  });
};
