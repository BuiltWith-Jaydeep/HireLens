// Super-admin requests — 👑 (/super/requests). New company registrations
// (email already verified) and company-detail changes, oldest first because
// they expire first. Each card shows the flags (shared host, free email,
// similar company name, LinkedIn already used…) as evidence to check.

import { EmptyState, PageHeader, SkeletonGrid, StateWrapper } from "../../components/ui";
import { InboxIcon } from "../../components/ui/icons";
import { RequestCard } from "../../features/access/RequestCard";
import { useApproveCompanyRequest, useCompanyRequests, useRejectCompanyRequest } from "../../hooks/usePlatform";

export default function SuperRequests() {
  const requests = useCompanyRequests();
  const approve = useApproveCompanyRequest();
  const reject = useRejectCompanyRequest();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Requests"
        description="Companies waiting to go live, and companies asking to change their name, website or LinkedIn. Tip: check the website and call the number on it if anything looks off."
      />
      <StateWrapper
        isLoading={requests.isLoading}
        isError={requests.isError}
        error={requests.error}
        data={requests.data}
        onRetry={() => requests.refetch()}
        loading={<SkeletonGrid count={2} />}
        empty={
          <EmptyState
            icon={<InboxIcon size={24} />}
            title="All caught up"
            description="New company registrations appear here once their admin verifies their email."
          />
        }
      >
        {(list) => (
          <div className="grid gap-4 xl:grid-cols-2">
            {list.map((r) => (
              <RequestCard
                key={r.id}
                request={r}
                busy={approve.isPending || reject.isPending}
                onApprove={(id) => approve.mutateAsync(id)}
                onReject={(id, reason) => reject.mutateAsync({ requestId: id, reason })}
              />
            ))}
          </div>
        )}
      </StateWrapper>
    </div>
  );
}
