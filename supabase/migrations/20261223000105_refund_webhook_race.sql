-- A provider's "refund succeeded" webhook can arrive before our own request to it has returned (tests/db/races.test.ts).
-- payment_apply_event then doesn't know the refund and records it as one made in the provider's dashboard; when our
-- request came back, payment_refund_attach hit the unique provider reference and failed. The payee saw an error for a
-- refund that worked, and the unmatched request held its amount back from any later refund for good.
--
-- Attaching now takes the order's lock first, as the webhook does, and when the provider's reference is already recorded
-- on this order it folds the request into that row: one refund, with the payee's own reason and name on it.

create or replace function public.payment_refund_attach(p_refund uuid, p_ref text, p_failed boolean default false)
returns public.payment_refunds language plpgsql security definer set search_path = '' as $$
declare
  r public.payment_refunds;
  req public.payment_refunds;
begin
  perform 1 from public.payment_orders o where o.id = (select f.order_id from public.payment_refunds f where f.id = p_refund) for update;
  select * into req from public.payment_refunds where id = p_refund and status = 'requested' for update;
  if not found then raise exception 'refund not requested' using errcode = '22023'; end if;

  if p_ref is not null then
    select * into r from public.payment_refunds where provider_refund_ref = p_ref and id <> req.id and order_id = req.order_id and requested_by is null for update;
    if found then
      delete from public.payment_refunds where id = req.id;
      update public.payment_refunds set reason = req.reason, requested_by = req.requested_by where id = r.id returning * into r;
      perform app.record_audit_for(r.creator_id, 'refund.submitted', 'payment_refund', r.id, jsonb_build_object('ref', p_ref, 'request', req.id));
      return r;
    end if;
  end if;

  update public.payment_refunds set provider_refund_ref = coalesce(p_ref, provider_refund_ref), status = case when p_failed then 'failed' else 'pending' end
  where id = req.id returning * into r;
  perform app.record_audit_for(r.creator_id, case when p_failed then 'refund.failed' else 'refund.submitted' end, 'payment_refund', r.id, jsonb_build_object('ref', p_ref));
  return r;
end
$$;
