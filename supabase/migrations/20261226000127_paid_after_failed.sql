-- A payment that succeeds after a failed attempt was reported on the same order is money received: it is booked, as it
-- already was after an expired one. Before, whichever report arrived first decided, and a paid order could stay "failed".
-- Found by tests/db/races.test.ts, which failed when "failed" got there first. Nothing else in the function changes.
create or replace function public.payment_apply_event(
  p_provider text, p_event_id text, p_event_type text, p_body_sha256 text, p_kind text,
  p_ref text default null, p_payment text default null, p_refund_ref text default null, p_amount bigint default null, p_currency text default null
) returns text language plpgsql security definer set search_path = ''
as $$
declare
  o public.payment_orders;
  r public.payment_refunds;
  v_outcome text := 'applied';
  v_summary jsonb := jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'ref', p_ref, 'payment', p_payment, 'refund', p_refund_ref, 'amount', p_amount, 'currency', p_currency));
begin
  if exists (select 1 from public.payment_events where provider = p_provider and provider_event_id = p_event_id) then return 'duplicate'; end if;

  if p_kind in ('paid', 'expired', 'failed') then
    select * into o from public.payment_orders where provider = p_provider and provider_order_ref = p_ref for update;
  elsif p_kind in ('refund_succeeded', 'refund_failed') then
    select * into o from public.payment_orders where provider = p_provider and provider_payment_ref = p_payment for update;
  end if;

  if o.id is null then
    v_outcome := 'unmatched';
  elsif p_kind = 'paid' then
    if o.status not in ('open', 'expired', 'failed') then
      v_outcome := 'duplicate_state';
    elsif exists (select 1 from public.payment_orders x where x.license_id = o.license_id and x.id <> o.id and x.status in ('paid', 'partially_refunded', 'refunded')) then
      -- Paid twice for one licence (e.g. an old link after a new one was paid): never settle it twice; an operator
      -- refunds it from the reconciliation report.
      v_outcome := 'ignored';
      perform app.record_audit_for(o.creator_id, 'payment.duplicate_charge', 'payment_order', o.id, v_summary);
    elsif p_amount is distinct from o.amount_minor or upper(p_currency) is distinct from o.currency then
      -- Never settle a different amount than the licence's: flag for reconciliation instead.
      v_outcome := 'ignored';
      perform app.record_audit_for(o.creator_id, 'payment.amount_mismatch', 'payment_order', o.id, v_summary);
    else
      -- A late payment on an expired or failed order wins; any newer live order for the licence is cancelled.
      update public.payment_orders set status = 'cancelled' where license_id = o.license_id and id <> o.id and status in ('created', 'open');
      update public.payment_orders set status = 'paid', provider_payment_ref = p_payment, paid_at = now() where id = o.id;
      perform app.post_journal(o.creator_id, o.currency, 'Licence fee received', o.id, null, jsonb_build_array(
        jsonb_build_object('account', 'provider_clearing:' || p_provider, 'debit', o.amount_minor),
        jsonb_build_object('account', 'creator_payable', 'credit', o.amount_minor)));
      -- Settle the creator's expected licence income (made from the LicenseActivated event) — or record it.
      update public.business_records set status = 'received', payment_order_id = o.id
      where source_type = 'license' and source_id = o.license_id and status = 'expected' and creator_id = o.creator_id;
      if not found then
        insert into public.business_records(creator_id, kind, direction, amount, currency, status, description, source_type, source_id, artifact_id, source_event_id, payment_order_id, settled_at)
        values (o.creator_id, 'license_income', 'in', o.amount_minor / power(10, app.currency_exponent(o.currency)), o.currency, 'received', left(o.description, 300), 'license', o.license_id, o.artifact_id,
                (select e.id from public.domain_events e where e.event_type = 'LicenseActivated' and e.aggregate_id = o.license_id order by e.occurred_at desc limit 1), o.id, now())
        on conflict (source_event_id) do update set status = 'received', payment_order_id = excluded.payment_order_id;
      end if;
      perform app.record_audit_for(o.creator_id, 'payment.received', 'payment_order', o.id, v_summary);
    end if;
  elsif p_kind in ('expired', 'failed') then
    if o.status = 'open' then
      update public.payment_orders set status = p_kind where id = o.id;
      perform app.record_audit_for(o.creator_id, 'payment.' || p_kind, 'payment_order', o.id, v_summary);
    else
      v_outcome := 'duplicate_state';
    end if;
  elsif p_kind = 'refund_succeeded' then
    select * into r from public.payment_refunds where provider_refund_ref = p_refund_ref for update;
    if r.id is not null and r.order_id <> o.id then
      -- The refund id belongs to another order: never move money across orders.
      v_outcome := 'ignored';
    elsif r.id is null then
      -- A refund made in the provider's dashboard: record it so the books match the provider.
      insert into public.payment_refunds(order_id, creator_id, amount_minor, reason, status, provider_refund_ref)
      values (o.id, o.creator_id, p_amount, 'Refunded at the payment provider', 'pending', p_refund_ref) returning * into r;
    end if;
    if v_outcome = 'ignored' then
      perform app.record_audit_for(o.creator_id, 'refund.order_mismatch', 'payment_order', o.id, v_summary);
    elsif r.status = 'succeeded' then
      v_outcome := 'duplicate_state';
    elsif r.amount_minor > o.amount_minor - o.refunded_minor then
      v_outcome := 'ignored';
      perform app.record_audit_for(o.creator_id, 'refund.amount_mismatch', 'payment_refund', r.id, v_summary);
    else
      update public.payment_refunds set status = 'succeeded', settled_at = now() where id = r.id;
      update public.payment_orders set refunded_minor = refunded_minor + r.amount_minor,
        status = case when refunded_minor + r.amount_minor >= amount_minor then 'refunded' else 'partially_refunded' end
      where id = o.id;
      perform app.post_journal(o.creator_id, o.currency, 'Licence fee refunded', o.id, r.id, jsonb_build_array(
        jsonb_build_object('account', 'creator_payable', 'debit', r.amount_minor),
        jsonb_build_object('account', 'provider_clearing:' || p_provider, 'credit', r.amount_minor)));
      -- A full refund cancels the income record; a partial one leaves it and the ledger carries the difference.
      if r.amount_minor + o.refunded_minor >= o.amount_minor then
        update public.business_records set status = 'cancelled' where payment_order_id = o.id;
      end if;
      perform app.record_audit_for(o.creator_id, 'refund.succeeded', 'payment_refund', r.id, v_summary);
    end if;
  elsif p_kind = 'refund_failed' then
    update public.payment_refunds set status = 'failed' where provider_refund_ref = p_refund_ref and order_id = o.id and status in ('requested', 'pending') returning * into r;
    if r.id is null then v_outcome := 'duplicate_state';
    else perform app.record_audit_for(o.creator_id, 'refund.failed', 'payment_refund', r.id, v_summary);
    end if;
  else
    v_outcome := 'ignored';
  end if;

  insert into public.payment_events(provider, provider_event_id, event_type, order_id, summary, body_sha256, outcome)
  values (p_provider, p_event_id, p_event_type, o.id, v_summary, p_body_sha256, v_outcome);
  return v_outcome;
end $$;
