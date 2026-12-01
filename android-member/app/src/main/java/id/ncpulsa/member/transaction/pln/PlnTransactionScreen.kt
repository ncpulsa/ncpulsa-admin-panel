package id.ncpulsa.member.transaction.pln

import id.ncpulsa.member.CategoryProductScreen
import id.ncpulsa.member.CategoryScreenArgs

import androidx.compose.runtime.Composable

/**
 * PLN token inquiry details are rendered inline by CategoryProductScreen,
 * directly below the meter/customer number input. No dialog or overlay.
 */
@Composable
internal fun PlnTransactionScreen(args: CategoryScreenArgs) {
    CategoryProductScreen(args)
}
