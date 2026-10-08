// The "email me about updates" switch (phases.md B15). Optimistic: the switch
// moves at once and goes back if the server refuses.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getEmailUpdates, getEmailView, setEmailUpdates, type EmailUpdates } from "../lib/api";
import { qk } from "./queryKeys";

export function useEmailUpdates(userId: string | undefined) {
  return useQuery({ queryKey: qk.emailUpdates(userId ?? ""), queryFn: getEmailUpdates, enabled: Boolean(userId) });
}

export function useSetEmailUpdates(userId: string) {
  const qc = useQueryClient();
  const key = qk.emailUpdates(userId);
  return useMutation({
    mutationFn: setEmailUpdates,
    onMutate: async (enabled) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<EmailUpdates>(key);
      qc.setQueryData<EmailUpdates>(key, { paused: before?.paused ?? false, enabled });
      return { before };
    },
    onError: (_err, _enabled, ctx) => qc.setQueryData(key, ctx?.before),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useEmailView(token: string | undefined) {
  return useQuery({
    queryKey: ["email-view", token],
    queryFn: () => getEmailView(token!),
    enabled: Boolean(token),
    retry: false,
    staleTime: Infinity,
  });
}
