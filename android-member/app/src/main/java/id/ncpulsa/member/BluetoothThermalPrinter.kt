package id.ncpulsa.member

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothSocket
import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.nio.charset.Charset
import java.util.UUID

object BluetoothThermalPrinter {
    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    const val PREFS_NAME = "ncpulsa_member"
    const val KEY_PRINTER_MAC = "printer_mac"
    const val KEY_PRINTER_NAME = "printer_name"
    const val KEY_PAPER_WIDTH = "printer_paper_width"

    fun pairedDevices(): List<BluetoothDevice> {
        val adapter = BluetoothAdapter.getDefaultAdapter()
            ?: throw IllegalStateException("Bluetooth tidak tersedia pada perangkat ini.")
        if (!adapter.isEnabled) throw IllegalStateException("Aktifkan Bluetooth terlebih dahulu.")
        return adapter.bondedDevices.orEmpty()
            .sortedBy { it.name ?: it.address }
    }

    suspend fun print(context: Context, address: String, receipt: String) = withContext(Dispatchers.IO) {
        val adapter = BluetoothAdapter.getDefaultAdapter()
            ?: throw IllegalStateException("Bluetooth tidak tersedia.")
        if (!adapter.isEnabled) throw IllegalStateException("Aktifkan Bluetooth terlebih dahulu.")
        val device = adapter.getRemoteDevice(address)
        var socket: BluetoothSocket? = null
        try {
            socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
            adapter.cancelDiscovery()
            socket.connect()
            val output = socket.outputStream
            output.write(byteArrayOf(0x1B, 0x40))
            output.write(byteArrayOf(0x1B, 0x61, 0x00))
            output.write(receipt.toByteArray(Charset.forName("CP437")))
            output.write(byteArrayOf(0x0A, 0x0A, 0x0A))
            output.write(byteArrayOf(0x1D, 0x56, 0x41, 0x10))
            output.flush()
        } finally {
            try { socket?.close() } catch (_: Exception) { }
        }
    }

    fun buildReceipt(
        transactionId: String,
        product: String,
        destination: String,
        amount: String,
        status: String,
        serialNumber: String,
        createdAt: String,
        paperWidth: Int
    ): String {
        val width = if (paperWidth == 58) 32 else 48
        fun line(char: Char = '-') = char.toString().repeat(width) + "\n"
        fun wrap(label: String, value: String): String {
            val prefix = "$label: "
            val available = (width - prefix.length).coerceAtLeast(8)
            val parts = value.chunked(available)
            return parts.mapIndexed { index, part ->
                (if (index == 0) prefix else " ".repeat(prefix.length)) + part
            }.joinToString("\n", postfix = "\n")
        }
        return buildString {
            append("NCPULSA\n")
            append(line('='))
            append("BUKTI TRANSAKSI\n")
            append(line())
            append(wrap("ID", transactionId))
            append(wrap("Produk", product))
            append(wrap("Tujuan", destination))
            append(wrap("Nominal", amount))
            append(wrap("Status", status.uppercase()))
            if (serialNumber.isNotBlank()) append(wrap("SN", serialNumber))
            append(wrap("Waktu", createdAt))
            append(line())
            append("Terima kasih telah menggunakan\n")
            append("layanan NcPulsa.\n")
            append(line('='))
        }
    }
}
