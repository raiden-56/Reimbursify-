import { useMemo, useState } from 'react';
import { Link as RouterLink, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Card, CardContent, Grid, Stack, Typography } from '@mui/material';
import { ErrorState, PageHeader, PageLoader } from '@/components/common';
import { ClaimTimeline } from '@/components/claims';
import { ReceiptPreview } from '@/components/receipt';
import { useNotify } from '@/hooks';
import { useClaimQuery, useCreateClaimMutation, useUpdateClaimMutation, useSubmitClaimMutation } from './api';
import { useCategoriesQuery, useMarkRecurringClaimedMutation, useRecurringQuery } from '@/features/workspace/api';
import { ClaimEditor, type ClaimFormValues } from './components/ClaimEditor';
import type { ClaimDetail } from '@/types/api';
import { money, todayISO } from '@/utils/format';

function Submitted({ claim }: { claim: ClaimDetail }) {
  return (
    <Card sx={{ maxWidth: 720, mx: 'auto' }}>
      <CardContent sx={{ textAlign: 'center', py: 5 }}>
        <Typography variant="h3">Claim submitted</Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          {claim.number} · {money(claim.amount)} {claim.waitingOn ? `is with ${claim.waitingOn}.` : ''}
        </Typography>
        <ClaimTimeline steps={claim.timeline} orientation="horizontal" />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="center" sx={{ mt: 3 }}>
          <Button variant="contained" component={RouterLink} to={`/app/claims/${claim.id}`}>Track this claim</Button>
          <Button variant="outlined" component={RouterLink} to="/app/claims/new">Create another</Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

/** Manual expense, mileage and edit-draft flows share the ClaimEditor. */
export default function ClaimFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const editing = !!id;
  const { data: claim, isLoading, error, refetch } = useClaimQuery(id ?? '', { skip: !editing });
  const { data: categories, isSuccess: catsReady } = useCategoriesQuery();
  const { data: recurring } = useRecurringQuery(undefined, { skip: !params.get('recurring') });
  const [create, { isLoading: creating }] = useCreateClaimMutation();
  const [update, { isLoading: updating }] = useUpdateClaimMutation();
  const [submitClaim, { isLoading: submitting }] = useSubmitClaimMutation();
  const [markRecurring] = useMarkRecurringClaimedMutation();
  const [done, setDone] = useState<ClaimDetail | null>(null);

  const recurringId = params.get('recurring');
  const rec = recurring?.find((r) => r.id === recurringId);

  const initial = useMemo<Partial<ClaimFormValues> | undefined>(() => {
    if (editing) {
      if (!claim) return undefined;
      return {
        type: claim.type,
        title: claim.title,
        categoryId: claim.category.id,
        merchant: claim.merchant ?? '',
        amount: claim.currency === 'INR' ? claim.amount : null,
        currency: claim.currency as ClaimFormValues['currency'],
        originalAmount: claim.originalAmount,
        exchangeRate: claim.exchangeRate,
        expenseDate: claim.expenseDate,
        businessPurpose: claim.businessPurpose ?? '',
        notes: claim.notes ?? '',
        projectCode: claim.projectCode ?? '',
        costCenter: claim.costCenter ?? '',
        invoiceNumber: claim.invoiceNumber ?? '',
        gstin: claim.gstin ?? '',
        taxAmount: claim.taxAmount,
        reportId: claim.reportId ?? '',
        duplicateResolution: claim.duplicateResolution ?? '',
        mileageFrom: claim.mileage?.from ?? '',
        mileageTo: claim.mileage?.to ?? '',
        distanceKm: claim.mileage?.distanceKm ?? null,
        vehicleType: (claim.mileage?.vehicleType as ClaimFormValues['vehicleType']) ?? 'CAR',
        roundTrip: claim.mileage?.roundTrip ?? false,
      };
    }
    if (!catsReady) return undefined;
    if (rec) return { title: `${rec.title} — ${new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' })}`, categoryId: rec.categoryId, merchant: rec.merchant ?? '', amount: rec.expectedAmount, expenseDate: todayISO() };
    const type = params.get('type') === 'MILEAGE' ? 'MILEAGE' : 'EXPENSE';
    return { type, title: type === 'MILEAGE' ? 'Mileage — ' : '', categoryId: type === 'MILEAGE' ? categories?.find((c) => c.code === 'MILEAGE')?.id ?? '' : '' };
  }, [editing, claim, catsReady, categories, params, rec]);

  if (editing && isLoading) return <PageLoader />;
  if (editing && (error || !claim)) return <ErrorState error={error} onRetry={refetch} />;
  if (editing && claim && !(claim.isOwner && ['DRAFT', 'INFO_REQUESTED'].includes(claim.status))) return <Navigate to={`/app/claims/${claim.id}`} replace />;
  if (done) return <Submitted claim={done} />;
  if (!initial) return <PageLoader />;

  const isMileage = initial.type === 'MILEAGE';
  return (
    <>
      <PageHeader
        title={editing ? `Edit ${claim!.number}` : isMileage ? 'New mileage claim' : 'New expense claim'}
        subtitle={editing ? (claim!.status === 'INFO_REQUESTED' ? 'Update the details, then send it back to your reviewer from the claim page.' : 'Changes are saved to your draft.') : 'Enter the details yourself — for expenses without a receipt, or when you prefer typing.'}
        crumbs={[{ label: 'Claims', to: '/app/claims' }, { label: editing ? claim!.number : 'New claim' }]}
      />
      {editing && claim?.receipt && (
        <Grid container spacing={2.5} sx={{ mb: 2.5 }}>
          <Grid size={{ xs: 12 }}>
            <ReceiptPreview receiptId={claim.receipt.id} mimeType={claim.receipt.mimeType} height={260} />
          </Grid>
        </Grid>
      )}
      <ClaimEditor
        initial={initial}
        receiptId={editing ? claim!.receiptId : null}
        claimId={editing ? claim!.id : undefined}
        duplicates={editing ? claim!.duplicateMatches ?? [] : []}
        hasReceiptOrAttachment={editing ? !!claim!.receiptId || claim!.attachments.length > 0 : false}
        submitting={creating || updating || submitting}
        primaryLabel={editing && claim!.status === 'INFO_REQUESTED' ? 'Save changes' : 'Submit claim'}
        allowDraft={!editing || claim!.status === 'DRAFT'}
        onSubmit={async (input, { submit }) => {
          try {
            if (editing) {
              await update({ id: claim!.id, body: input }).unwrap();
              if (submit && claim!.status === 'DRAFT') {
                const s = await submitClaim(claim!.id).unwrap();
                setDone(s);
                return;
              }
              notify.success('Changes saved');
              navigate(`/app/claims/${claim!.id}`);
            } else {
              const created = await create({ ...input, submit }).unwrap();
              if (rec) await markRecurring({ id: rec.id, claimId: created.id }).unwrap().catch(() => undefined);
              if (submit) setDone(created);
              else {
                notify.success('Saved as draft');
                navigate(`/app/claims/${created.id}`);
              }
            }
          } catch (e) {
            notify.error(e);
          }
        }}
      />
    </>
  );
}
