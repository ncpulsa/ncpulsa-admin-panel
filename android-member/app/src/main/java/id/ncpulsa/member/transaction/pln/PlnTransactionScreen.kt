package id.ncpulsa.member.transaction.pln

import id.ncpulsa.member.CategoryProductScreen
import id.ncpulsa.member.CategoryScreenArgs

import androidx.compose.runtime.Composable

/**
 * PLN inquiry details are rendered inline by CategoryProductScreen.
 * Do not open a dialog: the meter number remains in its input field and must
 * not be repeated in a second "No. Pengisian" row.
 */
@Composable
internal fun PlnTransactionScreen(args: CategoryScreenArgs) {
    CategoryProductScreen(args)
}
