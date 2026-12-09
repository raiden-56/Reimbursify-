import { useNavigate, useParams } from 'react-router-dom';
import { ErrorState, PageHeader, PageLoader } from '@/components/common';
import { useClaimQuery } from '@/features/claims/api';
import { ReviewPanel } from './components/ReviewPanel';

export default function ApprovalReviewPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data: claim, isLoading, error, refetch } = useClaimQuery(id);

  if (isLoading) return <PageLoader />;
  if (error || !claim) return <ErrorState error={error} onRetry={refetch} title="This claim couldn’t be loaded" />;

  return (
    <>
      <PageHeader
        title="Review claim"
        subtitle={claim.actions.length ? 'Check the receipt and policy findings, then decide.' : 'This claim is not waiting for your decision. You can still view its details.'}
        crumbs={[{ label: 'Approvals', to: '/app/approvals' }, { label: claim.number }]}
      />
      <ReviewPanel claim={claim} variant="manager" onDone={() => navigate('/app/approvals')} />
    </>
  );
}
