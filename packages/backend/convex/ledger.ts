import { internalQuery } from './_generated/server';
import { checkLedgerIntegrity } from './lib/ledger';

/** `npx convex run ledger:verify`: re-adds the whole ledger and reports anything that does not add up. */
export const verify = internalQuery({
  args: {},
  handler: async (ctx) => await checkLedgerIntegrity(ctx),
});
