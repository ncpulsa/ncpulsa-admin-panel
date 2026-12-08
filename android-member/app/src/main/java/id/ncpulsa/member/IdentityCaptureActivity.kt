package id.ncpulsa.member

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.text.InputType
import android.widget.EditText
import android.app.AlertDialog
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.graphics.Color as AndroidColor
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.storage.FirebaseStorage
import com.google.firebase.storage.StorageMetadata
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Camera-only identity capture. The KTP and selfie images stay in app-private cache;
 * this Activity deliberately does not expose a gallery picker or public storage URI.
 * Images upload to the member-private Firebase prefix; the backend stores only the NIK HMAC and object keys.
 */
class IdentityCaptureActivity : ComponentActivity() {
    private lateinit var previewView: PreviewView
    private lateinit var overlay: CaptureGuideView
    private lateinit var title: TextView
    private lateinit var hint: TextView
    private lateinit var captureButton: Button
    private lateinit var retakeButton: Button
    private lateinit var continueButton: Button
    private lateinit var retryCameraButton: Button
    private lateinit var cameraRoot: LinearLayout
    private lateinit var cameraExecutor: ExecutorService
    private val cameraHandler = Handler(Looper.getMainLooper())
    private var cameraTimeoutRunnable: Runnable? = null
    private var usingPerformanceFallback = false
    private var imageCapture: ImageCapture? = null
    private var currentStep = STEP_KTP
    private var ktpFile: File? = null
    private var selfieFile: File? = null
    private var reviewFile: File? = null
    private var ocrText = ""
    private var previewMode = false
    private var submitting = false
    private val memberToken by lazy { intent.getStringExtra(EXTRA_MEMBER_TOKEN).orEmpty() }
    private val capturing = AtomicBoolean(false)

    private val permissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startCamera() else {
            hint.text = "Izin kamera diperlukan untuk verifikasi identitas."
            captureButton.isEnabled = false
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        cameraExecutor = Executors.newSingleThreadExecutor()
        buildScreen()
        showTutorial()
        checkVerificationStatus()
    }

    private fun checkVerificationStatus() {
        if (memberToken.isBlank()) {
            showTutorial("Sesi member tidak ditemukan. Silakan login kembali sebelum memulai verifikasi.", allowStart = false)
            return
        }
        lifecycleScope.launch {
            try {
                val status = NcPulsaApi.identityVerification(memberToken)
                when (status.optString("status")) {
                    "pending" -> showExistingStatus("Pengajuan Sedang Ditinjau", "Foto KTP dan selfie sudah diterima. Mohon tunggu pemeriksaan admin.")
                    "approved" -> showExistingStatus("Akun Sudah Premium", "Identitas akun ini telah disetujui. Anda tidak perlu mengirim pengajuan lagi.")
                    "rejected" -> {
                        val note = status.optString("review_note").takeIf { it.isNotBlank() }
                        showTutorial(note?.let { "Pengajuan sebelumnya ditolak: $it. Silakan ikuti panduan dan ajukan kembali." }
                            ?: "Pengajuan sebelumnya ditolak. Silakan ikuti panduan dan ajukan kembali.")
                    }
                    else -> showTutorial()
                }
            } catch (_: Exception) {
                // Keep the tutorial visible when the status endpoint is temporarily unavailable.
                // The member can still proceed; submission will report any session/API issue clearly.
                showTutorial("Status verifikasi belum dapat diperiksa karena koneksi bermasalah. Periksa koneksi; panduan tetap dapat dibaca.")
            }
        }
    }

    private fun showExistingStatus(heading: String, message: String) {
        setContentView(cameraRoot)
        title.text = heading
        hint.text = message
        captureButton.visibility = View.GONE
        retakeButton.visibility = View.GONE
        continueButton.visibility = View.VISIBLE
        continueButton.text = "SELESAI"
        continueButton.setOnClickListener { finish() }
    }


    /**
     * Shown before requesting camera permission. The examples are generic illustrations,
     * not real identity documents or photos of real people.
     */
    private fun showTutorial(message: String? = null, allowStart: Boolean = true) {
        val screen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(AndroidColor.rgb(244, 248, 250))
        }
        ViewCompat.setOnApplyWindowInsetsListener(screen) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(screen)
        val scroll = android.widget.ScrollView(this).apply {
            setFillViewport(true)
            setBackgroundColor(AndroidColor.rgb(244, 248, 250))
        }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(24))
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(20))
            setBackgroundColor(AndroidColor.rgb(23, 162, 184))
        }
        addBackButton(header)
        header.addView(TextView(this).apply {
            text = "NcPulsa  •  VERIFIKASI MEMBER"
            setTextColor(AndroidColor.WHITE)
            textSize = 12f
            setTypeface(null, android.graphics.Typeface.BOLD)
        })
        header.addView(TextView(this).apply {
            text = "Panduan Verifikasi Identitas"
            setTextColor(AndroidColor.WHITE)
            textSize = 21f
            setTypeface(null, android.graphics.Typeface.BOLD)
            setPadding(0, dp(5), 0, 0)
        })
        header.addView(TextView(this).apply {
            text = "2 tahap foto: KTP asli, lalu selfie sambil memegang KTP."
            setTextColor(AndroidColor.WHITE)
            textSize = 14f
            setPadding(0, dp(8), 0, 0)
        })
        screen.addView(header, LinearLayout.LayoutParams(-1, -2))
        if (!message.isNullOrBlank()) {
            content.addView(TextView(this).apply {
                text = message
                setTextColor(AndroidColor.rgb(130, 72, 0))
                textSize = 13f
                setPadding(dp(12), dp(10), dp(12), dp(10))
                setBackgroundColor(AndroidColor.rgb(255, 242, 219))
            }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) })
        }
        content.addView(createTutorialSectionHeader("1. FOTO KTP", "Pastikan seluruh kartu terlihat jelas"), LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(18) })
        content.addView(TextView(this).apply {
            text = "Letakkan KTP asli mendatar. Seluruh sisi kartu, foto, dan tulisan harus masuk bingkai, fokus, tidak terpotong, serta tidak terkena pantulan cahaya."
            setTextColor(AndroidColor.rgb(65, 78, 88))
            textSize = 13f
            setPadding(0, dp(5), 0, dp(10))
        })
        content.addView(ImageView(this).apply {
            setImageResource(R.drawable.ktp)
            scaleType = ImageView.ScaleType.FIT_CENTER
            adjustViewBounds = true
            contentDescription = "Panduan contoh foto KTP"
        }, LinearLayout.LayoutParams(-1, dp(174)))
        content.addView(createTutorialSectionHeader("2. SELFIE + KTP", "Wajah dan KTP harus terlihat dalam satu foto"), LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(18) })
        content.addView(TextView(this).apply {
            text = "Hadapkan wajah ke kamera depan. Pegang KTP asli di samping wajah setinggi pipi, jangan menutupi wajah atau tulisan pada kartu. Wajah dan KTP harus terlihat jelas dalam satu foto."
            setTextColor(AndroidColor.rgb(65, 78, 88))
            textSize = 13f
            setPadding(0, dp(5), 0, dp(10))
        })
        content.addView(ImageView(this).apply {
            setImageResource(R.drawable.selfi_ktp)
            scaleType = ImageView.ScaleType.FIT_CENTER
            adjustViewBounds = true
            contentDescription = "Panduan contoh foto selfie sambil memegang KTP"
        }, LinearLayout.LayoutParams(-1, dp(200)))
        content.addView(TextView(this).apply {
            text = "Pastikan foto dibuat langsung melalui kamera NcPulsa. Jangan gunakan foto hasil edit atau foto KTP milik orang lain."
            setTextColor(AndroidColor.rgb(65, 78, 88))
            textSize = 12f
            setPadding(0, dp(12), 0, dp(12))
        })
        val start = Button(this).apply {
            text = "MULAI VERIFIKASI"
            isAllCaps = true
            isEnabled = allowStart
            text = if (allowStart) "MULAI VERIFIKASI" else "TUTUP"
            setOnClickListener {
                if (!allowStart) {
                    finish()
                } else {
                    setContentView(cameraRoot)
                    // Wait until PreviewView is attached and measured before binding CameraX.
                    previewView.post { requestCameraAccess() }
                }
            }
        }
        content.addView(start, LinearLayout.LayoutParams(-1, dp(54)).apply { topMargin = dp(6) })
        scroll.addView(content)
        screen.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(screen)
    }

    /** Petunjuk khusus setelah foto KTP diterima, sebelum kamera depan dibuka. */
    private fun showSelfieTutorial() {
        val screen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(AndroidColor.rgb(244, 248, 250))
        }
        ViewCompat.setOnApplyWindowInsetsListener(screen) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(screen)
        val scroll = android.widget.ScrollView(this).apply {
            setFillViewport(true)
            setBackgroundColor(AndroidColor.rgb(244, 248, 250))
        }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(24))
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(18), dp(20), dp(18))
            setBackgroundColor(AndroidColor.rgb(23, 162, 184))
        }
        addBackButton(header)
        header.addView(TextView(this).apply {
            text = "NcPulsa  •  VERIFIKASI MEMBER"
            setTextColor(AndroidColor.WHITE)
            textSize = 12f
            setTypeface(null, android.graphics.Typeface.BOLD)
        })
        header.addView(TextView(this).apply {
            text = "Tahap 2 dari 2 — Foto Selfie"
            setTextColor(AndroidColor.WHITE)
            textSize = 20f
            setTypeface(null, android.graphics.Typeface.BOLD)
            setPadding(0, dp(5), 0, 0)
        })
        header.addView(TextView(this).apply {
            text = "Foto KTP berhasil diambil. Selanjutnya ambil satu foto wajah sambil memegang KTP yang sama."
            setTextColor(AndroidColor.WHITE)
            textSize = 14f
            setPadding(0, dp(8), 0, 0)
        })
        screen.addView(header, LinearLayout.LayoutParams(-1, -2))
        content.addView(createTutorialSectionHeader("PANDUAN SELFIE + KTP", "Gunakan KTP yang sama dengan tahap pertama"), LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(18) })
        content.addView(TextView(this).apply {
            text = "1. Kamera depan akan terbuka. Hadapkan wajah ke kamera dan pastikan wajah terlihat utuh.\n2. Pegang KTP asli yang sama di samping pipi, jangan menutupi wajah, foto pada kartu, atau tulisan KTP.\n3. Pastikan wajah dan seluruh bagian penting KTP terlihat jelas, tidak buram, dan tidak silau.\n4. Ambil foto ketika wajah dan KTP sudah berada dalam satu bingkai."
            setTextColor(AndroidColor.rgb(65, 78, 88))
            textSize = 14f
            setPadding(0, dp(7), 0, dp(12))
        })
        content.addView(ImageView(this).apply {
            setImageResource(R.drawable.selfi_ktp)
            scaleType = ImageView.ScaleType.FIT_CENTER
            adjustViewBounds = true
            contentDescription = "Panduan contoh foto selfie sambil memegang KTP"
        }, LinearLayout.LayoutParams(-1, dp(210)))
        content.addView(TextView(this).apply {
            text = "Gunakan KTP yang sama dengan foto tahap pertama. Setelah selfie, Anda dapat meninjau foto sebelum mengirim pengajuan."
            setTextColor(AndroidColor.rgb(65, 78, 88))
            textSize = 13f
            setPadding(0, dp(12), 0, dp(14))
        })
        val openCamera = Button(this).apply {
            text = "LANJUT — BUKA KAMERA DEPAN"
            isAllCaps = true
            setOnClickListener {
                setContentView(cameraRoot)
                previewView.post { requestCameraAccess() }
            }
        }
        content.addView(openCamera, LinearLayout.LayoutParams(-1, dp(56)))
        scroll.addView(content)
        screen.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(screen)
    }

    private fun requestCameraAccess() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startCamera()
        } else {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    private fun buildScreen() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(AndroidColor.rgb(12, 25, 39))
        }
        cameraRoot = root
        // Keep header and every action button inside the safe area on gesture and 3-button navigation.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(root)
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(18), dp(20), dp(14))
            setBackgroundColor(AndroidColor.rgb(23, 162, 184))
        }
        addBackButton(header)
        title = TextView(this).apply {
            text = "Verifikasi Identitas • Foto KTP"
            setTextColor(AndroidColor.WHITE); textSize = 19f
            setTypeface(null, android.graphics.Typeface.BOLD)
        }
        hint = TextView(this).apply {
            text = "Letakkan KTP di dalam bingkai. Pastikan keempat sudut dan tulisan terlihat jelas."
            setTextColor(AndroidColor.WHITE); textSize = 13f
            setPadding(0, dp(6), 0, 0)
        }
        header.addView(title); header.addView(hint)
        root.addView(header)

        val cameraFrame = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(-1, 0, 1f)
        }
        previewView = PreviewView(this).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
            // Prefer CameraX's SurfaceView path for reliable device preview; fall back to TextureView below.
            implementationMode = PreviewView.ImplementationMode.PERFORMANCE
            setBackgroundColor(AndroidColor.BLACK)
        }
        previewView.previewStreamState.observe(this) { state ->
            if (state == PreviewView.StreamState.STREAMING) {
                cameraTimeoutRunnable?.let(cameraHandler::removeCallbacks)
                cameraTimeoutRunnable = null
                captureButton.isEnabled = true
                retryCameraButton.visibility = View.GONE
                hint.text = if (currentStep == STEP_KTP) {
                    "Letakkan KTP di dalam bingkai. Pastikan keempat sudut dan tulisan terlihat jelas."
                } else {
                    "Posisikan wajah dan pegang KTP di samping wajah."
                }
            }
        }
        overlay = CaptureGuideView(this)
        cameraFrame.addView(previewView, FrameLayout.LayoutParams(-1, -1))
        cameraFrame.addView(overlay, FrameLayout.LayoutParams(-1, -1))
        root.addView(cameraFrame)

        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(18), dp(12), dp(18), dp(18))
            setBackgroundColor(AndroidColor.rgb(12, 25, 39))
        }
        val row = LinearLayout(this).apply { gravity = Gravity.CENTER; orientation = LinearLayout.HORIZONTAL }
        captureButton = Button(this).apply {
            text = "AMBIL FOTO"
            setOnClickListener { capturePhoto() }
        }
        retakeButton = Button(this).apply {
            text = "ULANGI"
            visibility = View.GONE
            setOnClickListener { discardPreview() }
        }
        continueButton = Button(this).apply {
            text = "GUNAKAN FOTO"
            visibility = View.GONE
            setOnClickListener { acceptPhoto() }
        }
        row.addView(retakeButton, LinearLayout.LayoutParams(0, dp(52), 1f).apply { marginEnd = dp(8) })
        row.addView(captureButton, LinearLayout.LayoutParams(0, dp(52), 1f).apply { marginEnd = dp(8) })
        row.addView(continueButton, LinearLayout.LayoutParams(0, dp(52), 1f))
        actions.addView(row)
        retryCameraButton = Button(this).apply {
            text = "COBA LAGI BUKA KAMERA"
            visibility = View.GONE
            setOnClickListener {
                retryCameraButton.visibility = View.GONE
                usingPerformanceFallback = false
                previewView.implementationMode = PreviewView.ImplementationMode.PERFORMANCE
                startCamera()
            }
        }
        actions.addView(retryCameraButton, LinearLayout.LayoutParams(-1, dp(48)).apply {
            topMargin = dp(8)
        })
        root.addView(actions)
        setContentView(root)
    }

    private fun startCamera() {
        if (isFinishing || previewMode) return
        captureButton.isEnabled = false
        retryCameraButton.visibility = View.GONE
        hint.text = "Membuka kamera…"
        val selector = if (currentStep == STEP_SELFIE) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            try {
                val provider = providerFuture.get()
                if (!provider.hasCamera(selector)) {
                    throw IllegalStateException(if (currentStep == STEP_SELFIE) "Kamera depan tidak tersedia." else "Kamera belakang tidak tersedia.")
                }
                val preview = Preview.Builder().build().also {
                    it.setSurfaceProvider(previewView.surfaceProvider)
                }
                val capture = ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .setTargetRotation(previewView.display?.rotation ?: windowManager.defaultDisplay.rotation)
                    .build()
                provider.unbindAll()
                provider.bindToLifecycle(this, selector, preview, capture)
                imageCapture = capture

                cameraTimeoutRunnable?.let(cameraHandler::removeCallbacks)
                cameraTimeoutRunnable = Runnable {
                    if (previewView.previewStreamState.value != PreviewView.StreamState.STREAMING && !isFinishing) {
                        if (!usingPerformanceFallback) {
                            usingPerformanceFallback = true
                            hint.text = "Menyesuaikan mode tampilan kamera…"
                            try {
                                provider.unbindAll()
                                // TextureView is a compatibility fallback for devices with SurfaceView issues.
                                previewView.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                                previewView.post { startCamera() }
                            } catch (fallbackError: Exception) {
                                showCameraError(fallbackError)
                            }
                        } else {
                            showCameraError(IllegalStateException("Preview kamera belum mengirim gambar."))
                        }
                    }
                }.also { cameraHandler.postDelayed(it, 6000L) }
            } catch (e: Exception) {
                showCameraError(e)
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun showCameraError(error: Exception) {
        imageCapture = null
        captureButton.isEnabled = false
        retryCameraButton.visibility = View.VISIBLE
        val detail = error.localizedMessage?.takeIf { it.isNotBlank() }?.take(110)
        hint.text = if (detail != null) {
            "Kamera belum dapat menampilkan gambar ($detail). Tekan COBA LAGI."
        } else {
            "Kamera belum dapat menampilkan gambar. Periksa izin kamera lalu tekan COBA LAGI."
        }
    }

    private fun capturePhoto() {
        val capture = imageCapture
        if (capture == null) {
            showCameraError(IllegalStateException("Kamera belum siap."))
            return
        }
        if (!capturing.compareAndSet(false, true)) return
        captureButton.isEnabled = false
        val file = File(cacheDir, "identity_${if (currentStep == STEP_KTP) "ktp" else "selfie"}_${System.currentTimeMillis()}.jpg")
        val options = ImageCapture.OutputFileOptions.Builder(file).build()
        capture.takePicture(options, cameraExecutor, object : ImageCapture.OnImageSavedCallback {
            override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                runOnUiThread {
                    capturing.set(false)
                    captureButton.isEnabled = true
                    reviewFile = file
                    previewMode = true
                    showReview(file)
                }
            }
            override fun onError(exception: ImageCaptureException) {
                runOnUiThread {
                    capturing.set(false)
                    captureButton.isEnabled = true
                    hint.text = "Foto gagal diambil. Silakan coba kembali."
                }
            }
        })
    }

    private fun showReview(file: File) {
        val bitmap = BitmapFactory.decodeFile(file.absolutePath)
        val image = ImageView(this).apply {
            setImageBitmap(bitmap)
            scaleType = ImageView.ScaleType.FIT_CENTER
            setBackgroundColor(AndroidColor.BLACK)
        }
        val root = rootLayout()
        val cameraFrame = root.getChildAt(1) as FrameLayout
        cameraFrame.removeAllViews()
        cameraFrame.addView(image, FrameLayout.LayoutParams(-1, -1))
        title.text = if (currentStep == STEP_KTP) "Periksa Foto KTP" else "Periksa Foto Selfie"
        hint.text = if (currentStep == STEP_KTP) "Pastikan tulisan dan seluruh sisi KTP terbaca sebelum melanjutkan." else "Pastikan wajah dan KTP terlihat jelas dalam satu foto."
        captureButton.visibility = View.GONE
        retakeButton.visibility = View.VISIBLE
        continueButton.visibility = View.VISIBLE
        overlay.visibility = View.GONE
        if (currentStep == STEP_KTP) runKtpOcr(file)
    }

    private fun runKtpOcr(file: File) {
        hint.text = "Memeriksa keterbacaan tulisan KTP…"
        try {
            val image = InputImage.fromFilePath(this, android.net.Uri.fromFile(file))
            TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS).process(image)
                .addOnSuccessListener { result ->
                    ocrText = result.text
                    val nik = Regex("(?<!\\d)\\d{16}(?!\\d)").find(result.text)?.value
                    hint.text = if (nik != null) "NIK terbaca: $nik. Periksa kembali setelah foto digunakan." else
                        "Tulisan KTP belum terbaca otomatis. Pastikan foto tajam dan tidak silau, lalu ulangi bila perlu."
                }
                .addOnFailureListener {
                    hint.text = "OCR belum berhasil membaca tulisan. Pastikan foto KTP jelas."
                }
        } catch (_: Exception) {
            hint.text = "Foto tersimpan sementara. Pastikan seluruh tulisan KTP terlihat jelas."
        }
    }

    private fun discardPreview() {
        reviewFile?.delete()
        reviewFile = null
        previewMode = false
        val root = rootLayout()
        val frame = root.getChildAt(1) as FrameLayout
        frame.removeAllViews()
        frame.addView(previewView, FrameLayout.LayoutParams(-1, -1))
        frame.addView(overlay, FrameLayout.LayoutParams(-1, -1))
        overlay.visibility = View.VISIBLE
        title.text = if (currentStep == STEP_KTP) "Verifikasi Identitas • Foto KTP" else "Verifikasi Identitas • Selfie + KTP"
        hint.text = if (currentStep == STEP_KTP) "Letakkan KTP di dalam bingkai horizontal." else "Posisikan wajah di area kepala/bahu dan pegang KTP di samping wajah."
        captureButton.visibility = View.VISIBLE
        retakeButton.visibility = View.GONE
        continueButton.visibility = View.GONE
    }

    private fun acceptPhoto() {
        val file = reviewFile ?: return
        if (currentStep == STEP_KTP) {
            ktpFile = file
            currentStep = STEP_SELFIE
            discardPreviewWithoutDelete()
            overlay.mode = CaptureGuideView.MODE_SELFIE
            title.text = "Verifikasi Identitas • Selfie + KTP"
            hint.text = "Posisikan wajah dan KTP di dalam bingkai."
            showSelfieTutorial()
        } else {
            selfieFile = file
            requestNikConfirmation()
        }
    }

    private fun requestNikConfirmation() {
        val input = EditText(this).apply {
            hint = "Masukkan 16 digit NIK"
            inputType = InputType.TYPE_CLASS_NUMBER
            setText(Regex("(?<!\\d)\\d{16}(?!\\d)").find(ocrText)?.value.orEmpty())
            filters = arrayOf(android.text.InputFilter.LengthFilter(16))
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("Konfirmasi NIK")
            .setMessage("Periksa NIK yang terbaca dari KTP. NIK diproses untuk mencegah satu KTP digunakan pada beberapa akun.")
            .setView(input)
            .setNegativeButton("BATAL", null)
            .setPositiveButton("KIRIM PENGAJUAN", null)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val nik = input.text.toString().trim()
                if (!Regex("^\\d{16}$").matches(nik)) {
                    input.error = "NIK harus tepat 16 angka"
                    return@setOnClickListener
                }
                dialog.dismiss()
                uploadAndSubmit(nik)
            }
        }
        dialog.show()
    }

    private fun uploadAndSubmit(nik: String) {
        val ktp = ktpFile ?: return
        val selfie = selfieFile ?: return
        if (memberToken.isBlank()) {
            hint.text = "Sesi member tidak ditemukan. Silakan buka kembali verifikasi dari Profil."
            return
        }
        if (ktp.length() <= 0 || selfie.length() <= 0 || ktp.length() > MAX_IMAGE_BYTES || selfie.length() > MAX_IMAGE_BYTES) {
            hint.text = "Ukuran foto tidak valid atau melebihi 8 MB. Silakan ulangi pengambilan foto."
            return
        }
        submitting = true
        captureButton.isEnabled = false
        retakeButton.isEnabled = false
        continueButton.isEnabled = false
        hint.text = "Mengamankan foto dan mengirim pengajuan…"
        lifecycleScope.launch {
            var ktpKey: String? = null
            var selfieKey: String? = null
            var storage: FirebaseStorage? = null
            try {
                val storageToken = NcPulsaApi.identityStorageToken(memberToken).getString("custom_token")
                val app = withContext(Dispatchers.IO) {
                    FirebaseApp.getApps(this@IdentityCaptureActivity).firstOrNull { it.name == IDENTITY_APP_NAME }
                        ?: FirebaseApp.initializeApp(this@IdentityCaptureActivity, FirebaseApp.getInstance().options, IDENTITY_APP_NAME)
                        ?: throw IllegalStateException("Firebase belum siap untuk upload foto")
                }
                val auth = FirebaseAuth.getInstance(app)
                auth.signInWithCustomToken(storageToken).await()
                storage = FirebaseStorage.getInstance(app, STORAGE_BUCKET)
                val uid = auth.currentUser?.uid ?: throw IllegalStateException("Sesi penyimpanan tidak valid")
                val prefix = "identity-verifications/$uid/"
                ktpKey = prefix + java.util.UUID.randomUUID().toString() + ".jpg"
                selfieKey = prefix + java.util.UUID.randomUUID().toString() + ".jpg"
                val metadata = StorageMetadata.Builder().setContentType("image/jpeg").build()
                storage.reference.child(ktpKey!!).putFile(Uri.fromFile(ktp), metadata).await()
                storage.reference.child(selfieKey!!).putFile(Uri.fromFile(selfie), metadata).await()
                val result = NcPulsaApi.submitIdentityVerification(nik, ktpKey!!, selfieKey!!, memberToken)
                hint.text = result.optString("message", "Pengajuan berhasil dikirim.")
                title.text = "Pengajuan Terkirim"
                captureButton.visibility = View.GONE
                retakeButton.visibility = View.GONE
                continueButton.visibility = View.GONE
                ktp.delete()
                selfie.delete()
                ktpFile = null
                selfieFile = null
                reviewFile = null
                val done = Button(this@IdentityCaptureActivity).apply {
                    text = "SELESAI"
                    setOnClickListener { finish() }
                }
                (rootLayout().getChildAt(2) as LinearLayout).addView(done, LinearLayout.LayoutParams(-1, dp(52)))
            } catch (error: Exception) {
                try {
                    ktpKey?.let { storage?.reference?.child(it)?.delete()?.await() }
                    selfieKey?.let { storage?.reference?.child(it)?.delete()?.await() }
                } catch (_: Exception) { }
                hint.text = error.message?.take(180) ?: "Pengajuan gagal dikirim. Periksa koneksi dan coba kembali."
                captureButton.visibility = View.GONE
                retakeButton.visibility = View.GONE
                continueButton.visibility = View.VISIBLE
                continueButton.text = "COBA LAGI"
                continueButton.setOnClickListener { requestNikConfirmation() }
            } finally {
                submitting = false
                if (!isFinishing) {
                    captureButton.isEnabled = true
                    retakeButton.isEnabled = true
                    continueButton.isEnabled = true
                }
            }
        }
    }

    private fun discardPreviewWithoutDelete() {
        previewMode = false
        val root = findViewById<LinearLayout>(android.R.id.content).getChildAt(0) as LinearLayout
        val frame = root.getChildAt(1) as FrameLayout
        frame.removeAllViews()
        frame.addView(previewView, FrameLayout.LayoutParams(-1, -1))
        frame.addView(overlay, FrameLayout.LayoutParams(-1, -1))
        overlay.visibility = View.VISIBLE
        captureButton.visibility = View.VISIBLE
        retakeButton.visibility = View.GONE
        continueButton.visibility = View.GONE
    }

    override fun onDestroy() {
        if (!isChangingConfigurations) {
            ktpFile?.delete()
            selfieFile?.delete()
            if (reviewFile !== ktpFile && reviewFile !== selfieFile) reviewFile?.delete()
        }
        cameraTimeoutRunnable?.let(cameraHandler::removeCallbacks)
        cameraTimeoutRunnable = null
        super.onDestroy()
        cameraExecutor.shutdown()
    }

    private fun rootLayout(): LinearLayout =
        (findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0) as LinearLayout)

    /** Tombol panah kembali mengikuti ukuran dan gaya CategoryHeader NcPulsa. */
    private fun addBackButton(header: LinearLayout) {
        header.addView(TextView(this).apply {
            text = "←"
            contentDescription = "Kembali"
            setTextColor(AndroidColor.WHITE)
            textSize = 24f
            gravity = Gravity.CENTER
            isClickable = true
            isFocusable = true
            setOnClickListener { finish() }
        }, LinearLayout.LayoutParams(dp(48), dp(48)))
    }

    private fun createTutorialSectionHeader(heading: String, subtitle: String): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(11), dp(14), dp(11))
            setBackgroundColor(AndroidColor.rgb(224, 245, 248))
            addView(TextView(this@IdentityCaptureActivity).apply {
                text = heading
                setTextColor(AndroidColor.rgb(12, 91, 108))
                textSize = 15f
                setTypeface(null, android.graphics.Typeface.BOLD)
            })
            addView(TextView(this@IdentityCaptureActivity).apply {
                text = subtitle
                setTextColor(AndroidColor.rgb(65, 78, 88))
                textSize = 12f
                setPadding(0, dp(3), 0, 0)
            })
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()


    /** Simple, clearly fictional visual examples for the pre-camera tutorial. */
    class TutorialExampleView(context: android.content.Context, private val type: Int) : View(context) {
        private val bg = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AndroidColor.rgb(229, 239, 242) }
        private val card = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AndroidColor.WHITE }
        private val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AndroidColor.rgb(42, 62, 75) }
        private val accent = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AndroidColor.rgb(23, 162, 184) }
        private val skin = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AndroidColor.rgb(225, 178, 143) }
        private val shirt = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AndroidColor.rgb(23, 162, 184) }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            canvas.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), 20f, 20f, bg)
            if (type == TYPE_KTP) {
                val w = width * .72f
                val h = w / 1.586f
                val left = (width - w) / 2f
                val top = (height - h) / 2f
                val r = RectF(left, top, left + w, top + h)
                canvas.drawRoundRect(r, 14f, 14f, card)
                val photo = RectF(left + w * .07f, top + h * .20f, left + w * .32f, top + h * .82f)
                canvas.drawRoundRect(photo, 7f, 7f, accent)
                canvas.drawCircle(photo.centerX(), photo.top + photo.height() * .30f, photo.width() * .16f, skin)
                canvas.drawRoundRect(RectF(photo.left + 8f, photo.top + photo.height() * .52f, photo.right - 8f, photo.bottom - 6f), 12f, 12f, shirt)
                canvas.drawText("CONTOH KTP", left + w * .39f, top + h * .28f, textPaint(ink, 12f))
                canvas.drawText("NIK: 0000 0000 0000 0000", left + w * .39f, top + h * .48f, textPaint(ink, 8f))
                canvas.drawText("NAMA: CONTOH", left + w * .39f, top + h * .65f, textPaint(ink, 8f))
                canvas.drawText("DATA ILUSTRASI", left + w * .39f, top + h * .82f, textPaint(accent, 8f))
            } else {
                val cx = width * .43f
                val headY = height * .32f
                canvas.drawOval(RectF(cx - 35f, headY - 42f, cx + 35f, headY + 42f), skin)
                canvas.drawRoundRect(RectF(cx - 68f, headY + 38f, cx + 68f, height * .94f), 40f, 40f, shirt)
                val ktp = RectF(width * .64f, height * .39f, width * .91f, height * .70f)
                canvas.drawRoundRect(ktp, 8f, 8f, card)
                canvas.drawText("KTP", ktp.centerX(), ktp.centerY(), textPaint(accent, 13f).apply { textAlign = Paint.Align.CENTER })
                val hand = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = AndroidColor.rgb(225, 178, 143) }
                canvas.drawRoundRect(RectF(width * .55f, height * .56f, width * .68f, height * .64f), 12f, 12f, hand)
                canvas.drawText("WAJAH + KTP TERLIHAT", width * .43f, height * .97f, textPaint(ink, 9f).apply { textAlign = Paint.Align.CENTER })
            }
        }

        private fun textPaint(source: Paint, size: Float) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = source.color
            textSize = size * resources.displayMetrics.density
            typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
        }

        companion object {
            const val TYPE_KTP = 0
            const val TYPE_SELFIE = 1
        }
    }

    class CaptureGuideView(context: android.content.Context) : View(context) {
        var mode = MODE_KTP
            set(value) { field = value; invalidate() }
        private val shade = Paint( Paint.ANTI_ALIAS_FLAG).apply { color = 0x99000000.toInt() }
        private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = AndroidColor.WHITE; style = Paint.Style.STROKE; strokeWidth = 3f
        }
        private val accent = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = AndroidColor.rgb(23, 162, 184); style = Paint.Style.STROKE; strokeWidth = 6f
        }
        private val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = AndroidColor.WHITE; textSize = 34f; textAlign = Paint.Align.CENTER
            typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
        }
        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val w = width.toFloat(); val h = height.toFloat()
            if (mode == MODE_KTP) {
                val cardWidth = minOf(w * .88f, h * .48f * 1.586f)
                val cardHeight = cardWidth / 1.586f
                val rect = RectF((w - cardWidth) / 2f, (h - cardHeight) / 2f, (w + cardWidth) / 2f, (h + cardHeight) / 2f)
                drawFocus(canvas, rect, 28f)
                canvas.drawText("SEJAJARKAN KTP DI SINI", w / 2, rect.bottom + 62f, label)
            } else {
                val face = RectF(w * .30f, h * .12f, w * .70f, h * .55f)
                val shoulders = RectF(w * .16f, h * .42f, w * .84f, h * .91f)
                val cardLeft = w * .61f
                val cardTop = h * .53f
                val cardWidth = w * .33f
                val card = RectF(cardLeft, cardTop, cardLeft + cardWidth, cardTop + cardWidth / 1.586f)
                canvas.drawOval(face, accent)
                canvas.drawRoundRect(shoulders, 100f, 100f, line)
                canvas.drawRoundRect(card, 18f, 18f, accent)
                canvas.drawText("WAJAH", w * .5f, face.top - 18f, label)
                canvas.drawText("KTP", card.centerX(), card.bottom + 42f, label)
            }
        }
        private fun drawFocus(canvas: Canvas, rect: RectF, radius: Float) {
            canvas.drawRoundRect(rect, radius, radius, accent)
            val corner = 42f
            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = AndroidColor.WHITE; style = Paint.Style.STROKE; strokeWidth = 5f
            }
            canvas.drawRoundRect(rect, radius, radius, p)
        }
        companion object { const val MODE_KTP = 0; const val MODE_SELFIE = 1 }
    }

    companion object {
        const val EXTRA_MEMBER_TOKEN = "identity_member_token"
        private const val IDENTITY_APP_NAME = "ncpulsa-identity-upload"
        private const val STORAGE_BUCKET = "gs://ncpulsa-a67f6.firebasestorage.app"
        private const val MAX_IMAGE_BYTES = 8L * 1024L * 1024L
        const val EXTRA_KTP_PATH = "identity_ktp_path"
        const val EXTRA_SELFIE_PATH = "identity_selfie_path"
        const val EXTRA_OCR_TEXT = "identity_ocr_text"
        private const val STEP_KTP = 0
        private const val STEP_SELFIE = 1
    }
}