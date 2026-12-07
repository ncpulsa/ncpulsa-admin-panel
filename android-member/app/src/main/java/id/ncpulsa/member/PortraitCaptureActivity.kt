package id.ncpulsa.member

import android.os.Bundle
import android.widget.ImageButton
import com.journeyapps.barcodescanner.CaptureActivity
import com.journeyapps.barcodescanner.DecoratedBarcodeView

/**
 * Portrait-only PLN scanner with NcPulsa controls.
 * ZXing CaptureActivity continues to own camera permission, lifecycle and decoding.
 */
class PortraitCaptureActivity : CaptureActivity(), DecoratedBarcodeView.TorchListener {
    private lateinit var scannerView: DecoratedBarcodeView
    private lateinit var flashButton: ImageButton
    private var torchEnabled = false

    override fun initializeContent(): DecoratedBarcodeView {
        setContentView(R.layout.ncpulsa_pln_scanner)
        scannerView = findViewById(R.id.zxing_barcode_scanner)
        flashButton = findViewById(R.id.scanner_flash)

        scannerView.setTorchListener(this)
        findViewById<ImageButton>(R.id.scanner_back).setOnClickListener {
            scannerView.setTorchOff()
            finish()
        }
        flashButton.setOnClickListener {
            if (torchEnabled) {
                scannerView.setTorchOff()
            } else {
                scannerView.setTorchOn()
            }
        }
        return scannerView
    }

    override fun onTorchOn() {
        torchEnabled = true
        flashButton.setImageResource(R.drawable.ic_scanner_flash_on)
        flashButton.contentDescription = "Matikan lampu flash"
    }

    override fun onTorchOff() {
        torchEnabled = false
        flashButton.setImageResource(R.drawable.ic_scanner_flash_off)
        flashButton.contentDescription = "Nyalakan lampu flash"
    }

    override fun onDestroy() {
        if (::scannerView.isInitialized) {
            scannerView.setTorchOff()
        }
        super.onDestroy()
    }
}
