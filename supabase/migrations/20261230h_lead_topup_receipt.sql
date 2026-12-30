-- Lead credit top-ups (trade_topups) get an emailed receipt when marked paid, like Premium, Plus, gifts and customer
-- top-ups already do. Before this a business paid $100 to $500 by bank transfer and got no receipt.
do $$
declare f text;
begin
  f := pg_get_functiondef('public.money_receipt(text,bigint)'::regprocedure);
  if position('''leadcredit''' in f) = 0 then
    f := replace(f, 'elsif p_kind = ''plus'' then',
      'elsif p_kind = ''leadcredit'' then select worker_id, reference, pay_cents, format(''Lead credit (%s)'', public.money_txt(credit_cents)), paid_at into who, ref, amt, what, paid from trade_topups where id = p_id; elsif p_kind = ''plus'' then');
    f := replace(f, 'when ''tradie'' then ''trade_orders''', 'when ''tradie'' then ''trade_orders'' when ''leadcredit'' then ''trade_topups''');
    if position('''leadcredit''' in f) = 0 then raise exception 'money_receipt text not found'; end if;
    execute f;
  end if;
  f := pg_get_functiondef('public.admin_trade_topup_paid(bigint)'::regprocedure);
  if position('money_receipt' in f) = 0 then
    f := replace(f, 'perform public.notify(t.worker_id, ''Credit added''', 'perform public.money_receipt(''leadcredit'', t.id); perform public.notify(t.worker_id, ''Credit added''');
    if position('money_receipt' in f) = 0 then raise exception 'admin_trade_topup_paid text not found'; end if;
    execute f;
  end if;
end $$;
