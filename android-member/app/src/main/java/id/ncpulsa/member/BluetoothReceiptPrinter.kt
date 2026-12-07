package id.ncpulsa.member

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.nio.charset.Charset
import java.util.UUID

data class PairedPrinter(val name: String, val address: String)

// Permission is checked by requireConnectPermission() before each Bluetooth operation.
@SuppressLint("MissingPermission")
object BluetoothReceiptPrinter {
    @Volatile private var activeSocket: BluetoothSocket? = null
    @Volatile private var activeAddress: String? = null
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

    suspend fun connect(context: Context, address: String) = withContext(Dispatchers.IO) {
        requireConnectPermission(context)
        val adapter = BluetoothAdapter.getDefaultAdapter()
            ?: throw IllegalStateException("Perangkat ini tidak mendukung Bluetooth.")
        if (!adapter.isEnabled) throw IllegalStateException("Bluetooth sedang tidak aktif.")
        val current = activeSocket
        if (current?.isConnected == true && activeAddress == address) return@withContext
        disconnect()
        val device: BluetoothDevice = adapter.getRemoteDevice(address)
        val socket = device.createRfcommSocketToServiceRecord(sppUuid)
        try {
            socket.connect()
            activeSocket = socket
            activeAddress = address
        } catch (e: Exception) {
            try { socket.close() } catch (_: Exception) {}
            throw e
        }
    }

    suspend fun disconnect() = withContext(Dispatchers.IO) {
        try { activeSocket?.close() } catch (_: Exception) {}
        activeSocket = null
        activeAddress = null
    }

    fun isConnected(address: String? = null): Boolean {
        val socket = activeSocket ?: return false
        return socket.isConnected && (address == null || activeAddress == address)
    }

    suspend fun print(context: Context, address: String, receipt: String) = withContext(Dispatchers.IO) {
        requireConnectPermission(context)
        val socket = activeSocket
        if (socket == null || !socket.isConnected || activeAddress != address) {
            throw IllegalStateException("Printer belum terhubung. Pilih printer dan tunggu status Terhubung.")
        }
        val output = socket.outputStream
        output.write(byteArrayOf(0x1B, 0x40)) // ESC @: reset printer ke mode normal
        output.write(byteArrayOf(0x1B, 0x61, 0x00)) // rata kiri; posisi tengah sudah dihitung di teks preview
        output.write(byteArrayOf(0x1B, 0x21, 0x00)) // ukuran huruf normal
        output.write(byteArrayOf(0x1B, 0x45, 0x00)) // tanpa bold tambahan

        // Kirim setiap baris persis seperti formatThermalReceipt().
        // Spasi di depan baris dipertahankan agar judul dan token tetap di tengah
        // sama seperti yang terlihat pada preview aplikasi.
        val cp437 = Charset.forName("CP437")
        val lines = receipt.trimEnd().split('\n')
        val tokenHeading = lines.indexOfFirst { it.trim() == "-- TOKEN --" }
        val tokenLineIndices = if (tokenHeading >= 0) {
            val tokenStart = tokenHeading + 2
            val tokenEnd = (tokenStart until lines.size).firstOrNull { lines[it].isBlank() } ?: lines.size
            tokenStart until tokenEnd
        } else IntRange.EMPTY
        lines.forEachIndexed { index, line ->
            val isTokenLine = index in tokenLineIndices && line.isNotBlank()
            if (isTokenLine) {
                // Bold + double height + double width. Token lines are pre-wrapped
                // for the selected 32/48-column paper profile before reaching the printer.
                // Center the actual digits, not the normal-width padding from the receipt text.
                output.write(byteArrayOf(0x1B, 0x61, 0x01))
                output.write(byteArrayOf(0x1B, 0x21, 0x38))
                output.write(byteArrayOf(0x1B, 0x45, 0x01))
                output.write(line.trim().toByteArray(cp437))
            } else {
                output.write(line.toByteArray(cp437))
            }
            output.write(byteArrayOf(0x0A))
            if (isTokenLine) {
                output.write(byteArrayOf(0x1B, 0x21, 0x00))
                output.write(byteArrayOf(0x1B, 0x45, 0x00))
                output.write(byteArrayOf(0x1B, 0x61, 0x00))
            }
        }
        // Sisakan feed untuk ruang sobek/cutter; ini tidak mengubah isi struk.
        output.write(byteArrayOf(0x0A, 0x0A, 0x0A))
        output.write(byteArrayOf(0x1D, 0x56, 0x41, 0x10)) // partial cut
        output.flush()

    }
}
