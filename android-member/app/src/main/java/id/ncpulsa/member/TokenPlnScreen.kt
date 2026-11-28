package id.ncpulsa.member

import id.ncpulsa.member.transaction.pln.PlnTransactionScreen

/** Compatibility entry point; PLN UI implementation lives in transaction/pln. */
@androidx.compose.runtime.Composable
internal fun TokenPlnScreen(args: CategoryScreenArgs) {
    PlnTransactionScreen(args)
}
