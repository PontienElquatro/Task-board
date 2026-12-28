-- Private configuration remains accessible to its owner and BYPASSRLS roles.
alter table maat_private.account_deletion_config enable row level security;
