export type CashierSaleStatus =
  | 'created' | 'queued' | 'pending' | 'success' | 'failed' | 'cancelled' | 'unknown';

export type CashierProviderStatus = 'success' | 'failed' | 'pending' | 'unknown';
export type CashierSalePaymentMethod = 'cash' | 'member_wallet';

export type CashierSettlementDecision = {
  nextStatus: CashierSaleStatus;
  terminal: boolean;
  shouldUpdate: boolean;
  refundMemberWallet: boolean;
  cashReturnRequired: boolean;
  message: string;
};

/**
 * Pure decision layer for a cashier sale status check.
 *
 * This deliberately does not write D1 or contact Digiflazz. The eventual
 * persistence handler must apply the decision with a conditional UPDATE from
 * a non-terminal status and insert any wallet refund ledger row atomically.
 * An unknown/pending provider response must never release member funds.
 */
export function decideCashierSettlement(
  currentStatus: CashierSaleStatus,
  providerStatus: CashierProviderStatus,
  paymentMethod: CashierSalePaymentMethod
): CashierSettlementDecision {
  if (currentStatus === 'success' || currentStatus === 'failed' || currentStatus === 'cancelled') {
    return {
      nextStatus: currentStatus,
      terminal: true,
      shouldUpdate: false,
      refundMemberWallet: false,
      cashReturnRequired: false,
      message: 'Transaksi sudah berstatus akhir; tidak boleh diselesaikan ulang.'
    };
  }

  if (providerStatus === 'pending' || providerStatus === 'unknown') {
    return {
      nextStatus: providerStatus,
      terminal: false,
      shouldUpdate: currentStatus !== providerStatus,
      refundMemberWallet: false,
      cashReturnRequired: false,
      message: providerStatus === 'unknown'
        ? 'Status provider belum dapat dipastikan. Jangan kirim pesanan baru dan jangan kembalikan saldo.'
        : 'Transaksi masih diproses. Saldo member tetap ditahan.'
    };
  }

  if (providerStatus === 'success') {
    return {
      nextStatus: 'success',
      terminal: true,
      shouldUpdate: currentStatus !== 'success',
      refundMemberWallet: false,
      cashReturnRequired: false,
      message: 'Transaksi dikonfirmasi berhasil.'
    };
  }

  return {
    nextStatus: 'failed',
    terminal: true,
    shouldUpdate: currentStatus !== 'failed',
    refundMemberWallet: paymentMethod === 'member_wallet',
    cashReturnRequired: paymentMethod === 'cash',
    message: paymentMethod === 'member_wallet'
      ? 'Provider memastikan transaksi gagal; saldo member harus dikembalikan satu kali.'
      : 'Provider memastikan transaksi gagal; kasir harus mengembalikan uang tunai kepada pelanggan.'
  };
}
