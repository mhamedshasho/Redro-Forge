package com.redro.forge

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.content.Context
import android.text.InputType
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import org.json.JSONObject
import java.net.Inet4Address
import java.net.InetAddress
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : AppCompatActivity() {
    private lateinit var preview: PreviewView
    private lateinit var status: TextView
    private lateinit var details: TextView
    private lateinit var controlStatus: TextView
    private lateinit var serverUrlInput: EditText
    private lateinit var serverCodeInput: EditText
    private lateinit var phoneTokenInput: EditText
    private lateinit var claimButton: Button
    private lateinit var requestSessionButton: Button
    private lateinit var machineInfoButton: Button
    private lateinit var shutdownButton: Button
    private lateinit var restartButton: Button
    private lateinit var cameraExecutor: ExecutorService
    private lateinit var scanner: BarcodeScanner
    private val processing = AtomicBoolean(false)
    private var acceptedPairing: LocalPairingQr? = null
    private var activeSessionId: String? = null
    private lateinit var secureCredentials: SecureCredentialStore

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(17, 17, 20)
        window.navigationBarColor = Color.rgb(17, 17, 20)
        cameraExecutor = Executors.newSingleThreadExecutor()
        scanner = BarcodeScanning.getClient()
        secureCredentials = SecureCredentialStore(this)
        buildInterface()
        if (hasCameraPermission()) startCamera() else requestCameraPermission()
    }

    private fun buildInterface() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(28), dp(22), dp(18))
            setBackgroundColor(Color.rgb(17, 17, 20))
        }

        val brand = TextView(this).apply {
            text = "REDRO FORGE"
            textSize = 25f
            setTextColor(Color.rgb(239, 55, 66))
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }

        val heading = TextView(this).apply {
            text = "Connect your Windows PC"
            textSize = 19f
            setTextColor(Color.WHITE)
            setPadding(0, dp(8), 0, dp(4))
        }

        val subtitle = TextView(this).apply {
            text = "Local Wi-Fi pairing · Scan the QR code shown by Redro Forge Companion."
            textSize = 14f
            setTextColor(Color.LTGRAY)
        }

        preview = PreviewView(this).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }

        status = TextView(this).apply {
            text = "Waiting for camera permission…"
            textSize = 15f
            setTextColor(Color.rgb(255, 190, 95))
            setPadding(0, dp(14), 0, dp(8))
        }

        details = TextView(this).apply {
            text = "Pair the PC with the local QR, then optionally claim a Forge server credential for remote control."
            textSize = 13f
            setTextColor(Color.rgb(190, 190, 200))
        }

        val rescan = Button(this).apply {
            text = "Scan again"
            setOnClickListener {
                acceptedPairing = null
                status.text = "Scanning for a Redro Forge QR code…"
                details.text = "Keep the PC and phone on the same private Wi-Fi network."
            }
        }

        serverUrlInput = EditText(this).apply {
            hint = "https://forge.example.com"
            setTextColor(Color.WHITE)
            setHintTextColor(Color.GRAY)
            setSingleLine(true)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setText(getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("control_base_url", ""))
        }
        serverCodeInput = EditText(this).apply {
            hint = "8-digit server pairing code"
            setTextColor(Color.WHITE)
            setHintTextColor(Color.GRAY)
            setSingleLine(true)
            inputType = InputType.TYPE_CLASS_NUMBER
        }
        claimButton = Button(this).apply {
            text = "Pair phone with Forge server"
            setOnClickListener { claimServerPairing() }
        }
        phoneTokenInput = EditText(this).apply {
            hint = "Phone credential from server pairing"
            setTextColor(Color.WHITE)
            setHintTextColor(Color.GRAY)
            setSingleLine(true)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setText(secureCredentials.get("phone_token") ?: "")
        }
        controlStatus = TextView(this).apply {
            text = "Remote control is disabled until a phone credential and local Windows approval exist."
            textSize = 13f
            setTextColor(Color.rgb(190, 190, 200))
        }
        requestSessionButton = Button(this).apply {
            text = "Request approved control session"
            setOnClickListener { requestSession() }
        }
        machineInfoButton = Button(this).apply {
            text = "Read PC information"
            isEnabled = false
            setOnClickListener { runCommand("machine.info") }
        }
        shutdownButton = Button(this).apply {
            text = "Request shutdown"
            isEnabled = false
            setOnClickListener { runCommand("power.shutdown") }
        }
        restartButton = Button(this).apply {
            text = "Request restart"
            isEnabled = false
            setOnClickListener { runCommand("power.restart") }
        }
        val controlPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(TextView(this@MainActivity).apply {
                text = "Remote control via Forge server"
                textSize = 16f
                setTextColor(Color.WHITE)
            })
            addView(serverUrlInput)
            addView(serverCodeInput)
            addView(claimButton)
            addView(phoneTokenInput)
            addView(controlStatus)
            addView(requestSessionButton)
            addView(machineInfoButton)
            addView(shutdownButton)
            addView(restartButton)
        }

        root.addView(brand)
        root.addView(heading)
        root.addView(subtitle)
        root.addView(preview, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(330)
        ).apply { topMargin = dp(18) })
        root.addView(status)
        root.addView(controlPanel)
        root.addView(details, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f
        ))
        root.addView(rescan)
        setContentView(root)
    }

    private fun startCamera() {
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            val provider = providerFuture.get()
            val cameraPreview = Preview.Builder().build().also {
                it.surfaceProvider = preview.surfaceProvider
            }
            val analysis = ImageAnalysis.Builder()
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()

            analysis.setAnalyzer(cameraExecutor) { proxy ->
                val mediaImage = proxy.image
                if (mediaImage == null || acceptedPairing != null || !processing.compareAndSet(false, true)) {
                    proxy.close()
                    return@setAnalyzer
                }

                val image = InputImage.fromMediaImage(mediaImage, proxy.imageInfo.rotationDegrees)
                scanner.process(image)
                    .addOnSuccessListener { barcodes ->
                        val raw = barcodes.firstOrNull { it.format == Barcode.FORMAT_QR_CODE }?.rawValue
                        if (!raw.isNullOrBlank() && acceptedPairing == null) {
                            val result = validatePairingQr(raw)
                            runOnUiThread {
                                if (result.isSuccess) {
                                    acceptedPairing = result.getOrNull()
                                    status.text = "QR verified · pairing securely…"
                                    status.setTextColor(Color.rgb(120, 205, 145))
                                    val pairing = acceptedPairing!!
                                    details.text = "PC endpoint: ${pairing.endpoint}\nCertificate fingerprint: ${pairing.fingerprint}\nChallenge: verified\n\nConnecting to the PC over pinned HTTPS…"
                                    cameraExecutor.execute { pairWithPc(pairing) }
                                } else {
                                    status.text = "QR code not accepted"
                                    status.setTextColor(Color.rgb(255, 150, 150))
                                    details.text = result.exceptionOrNull()?.message ?: "Invalid pairing QR."
                                }
                            }
                        }
                    }
                    .addOnCompleteListener {
                        proxy.close()
                        processing.set(false)
                    }
            }

            try {
                provider.unbindAll()
                provider.bindToLifecycle(
                    this,
                    CameraSelector.DEFAULT_BACK_CAMERA,
                    cameraPreview,
                    analysis
                )
                status.text = "Scanning for a Redro Forge QR code…"
            } catch (error: Exception) {
                status.text = "Camera could not start"
                details.text = error.message ?: "Camera unavailable."
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun pairWithPc(pairing: LocalPairingQr) {
        var connection: HttpsURLConnection? = null
        try {
            connection = URL(pairing.endpoint).openConnection() as HttpsURLConnection
            connection.sslSocketFactory = pinnedSslContext(pairing.fingerprint).socketFactory
            connection.hostnameVerifier = HttpsURLConnection.getDefaultHostnameVerifier()
            connection.requestMethod = "POST"
            connection.connectTimeout = 8000
            connection.readTimeout = 8000
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            val payload = JSONObject().apply {
                put("challenge", pairing.challenge)
                put("deviceName", android.os.Build.MODEL ?: "Android phone")
            }.toString().toByteArray(Charsets.UTF_8)
            connection.outputStream.use { it.write(payload) }
            val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
            val response = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(response)
            if (connection.responseCode !in 200..299 || !json.optBoolean("ok", false)) {
                throw IllegalStateException(json.optString("error", "Pairing failed"))
            }
            secureCredentials.put("device_token", json.getString("token"))
            getSharedPreferences("redro_forge_pairing", Context.MODE_PRIVATE).edit()
                .putString("endpoint", pairing.endpoint)
                .putString("fingerprint", pairing.fingerprint)
                .apply()
            runOnUiThread {
                status.text = "PC paired securely"
                status.setTextColor(Color.rgb(120, 205, 145))
                details.text = "This phone is paired with the PC.\nToken stored locally.\nRemote commands remain disabled until a capability session is approved."
            }
        } catch (error: Exception) {
            runOnUiThread {
                status.text = "Secure pairing failed"
                status.setTextColor(Color.rgb(255, 150, 150))
                details.text = error.message ?: "Could not connect to the PC. Keep both devices on the same private Wi-Fi."
            }
        } finally {
            connection?.disconnect()
        }
    }

    private fun claimServerPairing() {
        val baseUrl = serverUrlInput.text.toString().trim()
        val code = serverCodeInput.text.toString().trim()
        if (!baseUrl.startsWith("https://") || !code.matches(Regex("^\\d{8}$"))) {
            controlStatus.text = "Enter the HTTPS server URL and its 8-digit pairing code."
            return
        }
        claimButton.isEnabled = false
        controlStatus.text = "Claiming the phone credential securely…"
        cameraExecutor.execute {
            try {
                val token = ServerPairingClient(baseUrl).claim(code, android.os.Build.MODEL ?: "Android phone")
                getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putString("control_base_url", baseUrl)
                    .apply()
                secureCredentials.put("phone_token", token)
                runOnUiThread {
                    phoneTokenInput.setText(token)
                    claimButton.isEnabled = true
                    controlStatus.text = "Phone paired with Forge server. Request a Windows-approved session next."
                }
            } catch (error: Exception) {
                runOnUiThread {
                    claimButton.isEnabled = true
                    controlStatus.text = "Server pairing failed: ${error.message ?: "network error"}"
                }
            }
        }
    }

    private fun requestSession() {
        val baseUrl = serverUrlInput.text.toString().trim()
        val token = phoneTokenInput.text.toString().trim()
        if (!baseUrl.startsWith("https://") || token.length < 40) {
            controlStatus.text = "Enter the HTTPS Forge server URL and the phone credential first."
            return
        }
        getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("control_base_url", baseUrl)
            .apply()
        secureCredentials.put("phone_token", token)
        requestSessionButton.isEnabled = false
        controlStatus.text = "Waiting for explicit approval on Windows…"
        cameraExecutor.execute {
            try {
                val response = ControlApiClient(baseUrl, token).requestSession(
                    listOf("ViewScreen", "ControlInput", "PowerActions"),
                    android.os.Build.MODEL ?: "Android phone"
                )
                runOnUiThread {
                    requestSessionButton.isEnabled = true
                    if (response.ok && !response.sessionId.isNullOrBlank()) {
                        activeSessionId = response.sessionId
                        controlStatus.text = "Session approved: ${response.granted.joinToString()}"
                        machineInfoButton.isEnabled = response.granted.contains("ViewScreen")
                        shutdownButton.isEnabled = response.granted.contains("PowerActions")
                        restartButton.isEnabled = response.granted.contains("PowerActions")
                    } else {
                        controlStatus.text = "Session denied: ${response.error ?: "Windows did not approve it."}"
                    }
                }
            } catch (error: Exception) {
                runOnUiThread {
                    requestSessionButton.isEnabled = true
                    controlStatus.text = "Session request failed: ${error.message ?: "network error"}"
                }
            }
        }
    }

    private fun runCommand(name: String) {
        val sessionId = activeSessionId
        val baseUrl = serverUrlInput.text.toString().trim()
        val token = phoneTokenInput.text.toString().trim()
        if (sessionId.isNullOrBlank() || !baseUrl.startsWith("https://") || token.length < 40) {
            controlStatus.text = "Request and receive a Windows-approved session first."
            return
        }
        setCommandButtonsEnabled(false)
        controlStatus.text = "Waiting for the Windows Companion result…"
        cameraExecutor.execute {
            try {
                val response = ControlApiClient(baseUrl, token).executeCommand(sessionId, name)
                runOnUiThread {
                    setCommandButtonsEnabled(true)
                    controlStatus.text = if (response.ok) {
                        "Command completed: ${response.result ?: "ok"}"
                    } else {
                        "Command refused: ${response.error ?: "not approved"}"
                    }
                }
            } catch (error: Exception) {
                runOnUiThread {
                    setCommandButtonsEnabled(true)
                    controlStatus.text = "Command failed: ${error.message ?: "network error"}"
                }
            }
        }
    }

    private fun setCommandButtonsEnabled(enabled: Boolean) {
        val hasSession = !activeSessionId.isNullOrBlank()
        machineInfoButton.isEnabled = enabled && hasSession
        shutdownButton.isEnabled = enabled && hasSession
        restartButton.isEnabled = enabled && hasSession
    }

    private fun pinnedSslContext(expectedFingerprint: String): SSLContext {
        val normalized = expectedFingerprint.replace(":", "").lowercase()
        val trustManager = object : X509TrustManager {
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = Unit
            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
                require(chain.isNotEmpty()) { "Server did not provide a certificate" }
                val actual = MessageDigest.getInstance("SHA-256").digest(chain[0].encoded).joinToString("") { "%02x".format(it) }
                require(actual == normalized) { "Certificate fingerprint mismatch" }
            }
        }
        return SSLContext.getInstance("TLS").apply { init(null, arrayOf<TrustManager>(trustManager), null) }
    }

    private fun validatePairingQr(raw: String): Result<LocalPairingQr> = runCatching {
        require(raw.length <= 4096) { "QR payload is too large." }
        val json = JSONObject(raw)
        require(json.optInt("v", -1) == 1) { "Unsupported pairing protocol version." }

        val endpointText = json.getString("endpoint")
        val uri = URI(endpointText)
        require(uri.scheme.equals("https", true)) { "Only HTTPS local endpoints are accepted." }
        require(uri.userInfo == null && uri.fragment == null) { "Endpoint contains unsupported URL fields." }
        require(uri.host != null && isPrivateIpv4(uri.host)) { "The endpoint must use a private IPv4 LAN address." }
        require(uri.port in 1..65535) { "A valid explicit local port is required." }

        val fingerprint = json.getString("fingerprint").replace(":", "").lowercase()
        require(fingerprint.matches(Regex("^[a-f0-9]{64}$"))) { "Certificate fingerprint must be SHA-256." }

        val challenge = json.getString("challenge")
        require(challenge.length in 32..128 && challenge.matches(Regex("^[A-Za-z0-9_-]+$"))) {
            "Pairing challenge format is invalid."
        }

        val expiresAt = json.getLong("expiresAt")
        val expiryMillis = if (expiresAt < 10_000_000_000L) expiresAt * 1000 else expiresAt
        require(expiryMillis > System.currentTimeMillis()) { "This pairing QR has expired." }
        require(expiryMillis - System.currentTimeMillis() <= 5 * 60 * 1000) {
            "Pairing QR lifetime exceeds the allowed limit."
        }

        LocalPairingQr(uri.toString(), fingerprint, challenge, expiryMillis)
    }

    private fun isPrivateIpv4(host: String): Boolean {
        if (!host.matches(Regex("^(?:[0-9]{1,3}\\.){3}[0-9]{1,3}$"))) return false
        val address = InetAddress.getByName(host)
        if (address !is Inet4Address) return false
        val bytes = address.address.map { it.toInt() and 0xff }
        return bytes[0] == 10 ||
            (bytes[0] == 172 && bytes[1] in 16..31) ||
            (bytes[0] == 192 && bytes[1] == 168)
    }

    private fun hasCameraPermission() =
        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    private fun requestCameraPermission() {
        ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), CAMERA_REQUEST)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == CAMERA_REQUEST) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) startCamera()
            else {
                status.text = "Camera permission is required to scan the PC QR code."
                details.text = "Enable camera permission in Android settings and reopen Redro Forge."
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        cameraExecutor.shutdown()
        scanner.close()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private data class LocalPairingQr(
        val endpoint: String,
        val fingerprint: String,
        val challenge: String,
        val expiresAt: Long
    )

    companion object {
        private const val CAMERA_REQUEST = 4102
        private const val PREFS = "redro_forge_pairing"
    }
}
