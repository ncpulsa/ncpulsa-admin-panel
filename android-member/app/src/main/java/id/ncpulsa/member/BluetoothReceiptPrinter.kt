package id.ncpulsa.member

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.nio.charset.Charset
import java.util.UUID

data class PairedPrinter(val name: String, val address: String)

object BluetoothReceiptPrinter {
    private val sppUuid: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    private fun requireConnectPermission(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) throw SecurityException("Izinkan akses Bluetooth untuk memilih printer.")
    }

    fun pairedDevices(context: Context): List<PairedPrinter> {
        requireConnectPermission(context)
        val adapter = BluetoothAdapter.getDefaultAdapter()
            ?: throw IllegalStateException("Perangkat ini tidak mendukung Bluetooth.")
        if (!adapter.isEnabled) throw IllegalStateException("Aktifkan Bluetooth terlebih dahulu.")
        return adapter.bondedDevices
            .map { PairedPrinter(it.name?.takeIf(String::isNotBlank) ?: "Printer Bluetooth", it.address) }
            .sortedBy { it.name.lowercase() }
    }

    suspend fun print(context: Context, address: String, receipt: String) = withContext(Dispatchers.IO) {
        requireConnectPermission(context)
        val adapter = BluetoothAdapter.getDefaultAdapter()
            ?: throw IllegalStateException("Perangkat ini tidak mendukung Bluetooth.")
        if (!adapter.isEnabled) throw IllegalStateException("Bluetooth sedang tidak aktif.")
        val device: BluetoothDevice = adapter.getRemoteDevice(address)
        val socket = device.createRfcommSocketToServiceRecord(sppUuid)
        try {
            socket.connect()
            val output = socket.outputStream
            output.write(byteArrayOf(0x1B, 0x40)) // ESC @: initialize printer
            // Print the SN row with ESC/POS Font B (condensed) so a long serial
            // number has the best chance to stay on one physical line. MainActivity
            // keeps the receipt text clean for preview and sharing.
            val cp437 = Charset.forName("CP437")
            receipt.split('\n').forEach { line ->
                val isSerialRow = line.startsWith("SN") && line.length > 2 && line.substring(2).trimStart().startsWith(":")
                if (isSerialRow) output.write(byteArrayOf(0x1B, 0x4D, 0x01)) // Font B
                output.write(line.toByteArray(cp437))
                if (isSerialRow) output.write(byteArrayOf(0x1B, 0x4D, 0x00)) // Font A
                output.write(byteArrayOf(0x0A))
            }
            output.write(byteArrayOf(0x0A, 0x0A, 0x0A))
            output.write(byteArrayOf(0x1D, 0x56, 0x41, 0x10)) // partial cut
            output.flush()
        } finally {
            try { socket.close() } catch (_: Exception) {}
        }
    }
}
