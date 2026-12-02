"use client";

import { useState } from "react";
import { Card, OfflineBanner } from "@/components/ui";
import {
  AccountsHoldingsTable,
  type AccountRow,
} from "@/components/account-list";
import { AccountEditModal } from "@/components/account-edit-modal";
import { AccountTransferModal } from "@/components/account-transfer-modal";
import { AccountTransferHistory } from "@/components/account-transfer-history";
import type { AccountActivityRow } from "@/lib/account-metrics";
import type { TransferHistoryRow } from "@/lib/transfers";

export function AccountsSection({
  accounts,
  transfers,
  activityByAccount,
  baseCurrency,
  cashTotalBase,
  fxStale,
}: {
  accounts: AccountRow[];
  transfers: TransferHistoryRow[];
  activityByAccount: Record<number, AccountActivityRow[]>;
  baseCurrency: string;
  cashTotalBase: number;
  fxStale?: boolean;
}) {
  const [editingAccount, setEditingAccount] = useState<AccountRow | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [transferFromId, setTransferFromId] = useState<number | null>(null);
  const [editingTransfer, setEditingTransfer] =
    useState<TransferHistoryRow | null>(null);
  const [addDefaultType, setAddDefaultType] = useState<
    "checking" | "savings" | "cash"
  >("checking");

  function openAddAccount(type: "checking" | "savings" | "cash" = "checking") {
    setAddDefaultType(type);
    setIsAdding(true);
  }

  function openTransfer(fromId?: number) {
    setTransferFromId(fromId ?? null);
    setIsTransferring(true);
  }

  function closeTransfer() {
    setIsTransferring(false);
    setTransferFromId(null);
  }

  return (
    <>
      <OfflineBanner fxStale={fxStale} />

      <Card className="mb-8 mt-6">
        <AccountsHoldingsTable
          accounts={accounts}
          activityByAccount={activityByAccount}
          baseCurrency={baseCurrency}
          cashTotalBase={cashTotalBase}
          onEdit={setEditingAccount}
          onAddAccount={() => openAddAccount("checking")}
          onAddCash={() => openAddAccount("cash")}
          onTransfer={() => openTransfer()}
          onTransferFrom={(accountId) => openTransfer(accountId)}
        />
      </Card>

      <AccountTransferHistory
        transfers={transfers}
        onEdit={setEditingTransfer}
      />

      <AccountEditModal
        account={editingAccount}
        open={editingAccount !== null || isAdding}
        defaultType={addDefaultType}
        onClose={() => {
          setEditingAccount(null);
          setIsAdding(false);
          setAddDefaultType("checking");
        }}
      />

      <AccountTransferModal
        accounts={accounts}
        open={isTransferring}
        defaultFromId={transferFromId ?? undefined}
        onClose={closeTransfer}
      />

      <AccountTransferModal
        accounts={accounts}
        transfer={editingTransfer}
        open={editingTransfer !== null}
        onClose={() => setEditingTransfer(null)}
      />
    </>
  );
}
