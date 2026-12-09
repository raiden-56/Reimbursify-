import { useNavigate, useParams } from 'react-router-dom';
import { ErrorState, PageHeader, PageLoader } from '@/components/common';
import { useClaimQuery } from '@/features/claims/api';
import { ReviewPanel } from '@/features/approvals/components/ReviewPanel';

export default function FinanceClaimPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data: claim, isLoading, error, refetch } = useClaimQuery(id);

  if (isLoading) return <PageLoader />;
  if (error || !claim) return <ErrorState error={error} onRetry={refetch} title="This claim couldn’t be loaded" />;

  return (
    <>
      <PageHeader
        title="Finance verification"
        subtitle={claim.actions.includes('FINANCE_VERIFY') ? 'Confirm the amount, documents and tax details before scheduling payment.' : 'This claim is not waiting for finance verification.'}
        crumbs={[{ label: 'Finance', to: '/app/finance' }, { label: 'Verification & payouts', to: '/app/finance/queue' }, { label: claim.number }]}
      />
      <ReviewPanel claim={claim} variant="finance" onDone={(d) => navigate(d === 'APPROVE' ? '/app/finance/queue?stage=payable' : '/app/finance/queue')} />
    </>
  );
}
