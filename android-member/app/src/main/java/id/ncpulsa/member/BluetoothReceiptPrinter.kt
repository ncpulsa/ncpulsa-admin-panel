package id.ncpulsa.member

import android.Manifest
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
        output.write(byteArrayOf(0x1B, 0x40)) // ESC @: initialize printer
        val cp437 = Charset.forName("CP437")
        val lines = receipt.split('\n')
        val snHeadingIndex = lines.indexOf("-- SN/TOKEN/NO.REF --")
        val tokenHeadingIndex = lines.indexOf("-- TOKEN --").takeIf { it >= 0 } ?: Int.MIN_VALUE
        val footerStartIndex = lines.indexOf("Harap Simpan struk ini sebagai")
        val footerEndIndex = lines.indexOf("tanda bukti pembayaran yang sah")
        lines.forEachIndexed { index, line ->
            when (index) {
                0, 1, 2, 3 -> {
                    // Header struk PLN memiliki dua baris judul; struk biasa tetap aman.
                    output.write(byteArrayOf(0x1B, 0x61, 0x01))
                    if (index == 0 || index == 2 || index == 3) output.write(byteArrayOf(0x1B, 0x45, 0x01))
                    output.write(line.trim().toByteArray(cp437))
                    output.write(byteArrayOf(0x0A, 0x1B, 0x45, 0x00, 0x1B, 0x61, 0x00))
                }
                snHeadingIndex -> {
                    output.write(byteArrayOf(0x1B, 0x61, 0x01)) // center
                    output.write(byteArrayOf(0x1B, 0x45, 0x01)) // bold
                    output.write(line.toByteArray(cp437))
                    output.write(byteArrayOf(0x0A, 0x1B, 0x45, 0x00))
                    output.write(byteArrayOf(0x1B, 0x61, 0x00))
                }
                snHeadingIndex + 2 -> {
                    output.write(byteArrayOf(0x1B, 0x61, 0x01)) // center
                    output.write(byteArrayOf(0x1B, 0x45, 0x01)) // bold
                    output.write(byteArrayOf(0x1B, 0x21, 0x10)) // double height
                    output.write(line.toByteArray(cp437))
                    output.write(byteArrayOf(0x0A, 0x1B, 0x21, 0x00, 0x1B, 0x45, 0x00))
                    output.write(byteArrayOf(0x1B, 0x61, 0x00))
                }
                in (tokenHeadingIndex + 2)..(tokenHeadingIndex + 3) -> {
                    output.write(byteArrayOf(0x1B, 0x61, 0x01)) // center
                    output.write(byteArrayOf(0x1B, 0x45, 0x01)) // bold
                    output.write(byteArrayOf(0x1B, 0x21, 0x10)) // double height
                    output.write(line.toByteArray(cp437))
                    output.write(byteArrayOf(0x0A, 0x1B, 0x21, 0x00, 0x1B, 0x45, 0x00))
                    output.write(byteArrayOf(0x1B, 0x61, 0x00))
                }
                footerStartIndex, footerEndIndex -> {
                    output.write(byteArrayOf(0x1B, 0x61, 0x01)) // center
                    output.write(byteArrayOf(0x1B, 0x45, 0x01)) // bold
                    output.write(line.toByteArray(cp437))
                    output.write(byteArrayOf(0x0A, 0x1B, 0x45, 0x00))
                    output.write(byteArrayOf(0x1B, 0x61, 0x00))
                }
                else -> {
                    output.write(line.toByteArray(cp437))
                    output.write(byteArrayOf(0x0A))
                }
            }
        }
        output.write(byteArrayOf(0x0A, 0x0A, 0x0A))
        output.write(byteArrayOf(0x1D, 0x56, 0x41, 0x10)) // partial cut
        output.flush()
    }
}
