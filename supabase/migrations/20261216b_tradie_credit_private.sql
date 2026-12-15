-- Only the database itself reads a tradie's credit by id; tradies see their own through my_trade_credit().
revoke execute on function public.trade_balance(uuid) from public, anon, authenticated;
