package app.caselog

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.MediaStore
import android.graphics.BitmapFactory
import android.util.Base64
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import java.io.File

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var chooserCb: ValueCallback<Array<Uri>>? = null
    private var camUri: Uri? = null
    private var pendingSave: ByteArray? = null
    private val idRe = Regex("[0-9a-f]{32}")
    private val recognizer by lazy {
        TextRecognition.getClient(ChineseTextRecognizerOptions.Builder().build())
    }

    private fun ocrDone(token: String, json: String?) {
        runOnUiThread {
            web.evaluateJavascript("window.__ocrDone('" + token + "'," + (json ?: "null") + ")", null)
        }
    }

    private fun blobDir(): File {
        val d = File(filesDir, "blobs")
        if (!d.exists()) d.mkdirs()
        return d
    }

    private val chooser =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
            val cb = chooserCb
            chooserCb = null
            if (cb != null) {
                var res: Array<Uri>? = null
                if (r.resultCode == Activity.RESULT_OK) {
                    val u = r.data?.data
                    res = if (u != null) arrayOf(u) else camUri?.let { arrayOf(it) }
                }
                cb.onReceiveValue(res)
            }
        }

    private val saver =
        registerForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri ->
            val data = pendingSave
            pendingSave = null
            var code = "declined"
            if (uri != null) {
                code = "error"
                if (data != null) {
                    try {
                        contentResolver.openOutputStream(uri)?.use { it.write(data) }
                        code = "ok"
                    } catch (e: Exception) {
                        code = "error"
                    }
                }
            }
            web.evaluateJavascript("window.__saveResult&&window.__saveResult('$code')", null)
        }

    inner class Bridge {
        @JavascriptInterface
        fun putBlob(id: String, b64: String): Boolean {
            if (!idRe.matches(id)) return false
            return try {
                File(blobDir(), id).writeBytes(Base64.decode(b64, Base64.DEFAULT))
                true
            } catch (e: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun delBlob(id: String) {
            if (idRe.matches(id)) File(blobDir(), id).delete()
        }

        @JavascriptInterface
        fun ocr(token: String, b64: String) {
            if (!Regex("[0-9a-f]{32}").matches(token)) return
            Thread {
                try {
                    val bytes = Base64.decode(b64, Base64.DEFAULT)
                    val bo = BitmapFactory.Options()
                    bo.inJustDecodeBounds = true
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bo)
                    var sample = 1
                    while (maxOf(bo.outWidth, bo.outHeight) / sample > 3200) sample *= 2
                    val bo2 = BitmapFactory.Options()
                    bo2.inSampleSize = sample
                    val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bo2)
                    if (bmp == null) {
                        ocrDone(token, null)
                    } else {
                        recognizer.process(InputImage.fromBitmap(bmp, 0))
                            .addOnSuccessListener { t ->
                                val arr = JSONArray()
                                for (b in t.textBlocks) {
                                    for (l in b.lines) {
                                        val r = l.boundingBox
                                        if (r != null) {
                                            arr.put(
                                                JSONObject().put("s", l.text)
                                                    .put("x0", r.left).put("y0", r.top)
                                                    .put("x1", r.right).put("y1", r.bottom)
                                            )
                                        }
                                    }
                                }
                                val out = JSONObject().put("w", bmp.width).put("h", bmp.height).put("lines", arr)
                                ocrDone(token, out.toString())
                            }
                            .addOnFailureListener { ocrDone(token, null) }
                    }
                } catch (e: Throwable) {
                    ocrDone(token, null)
                }
            }.start()
        }

        @JavascriptInterface
        fun saveFile(name: String, b64: String) {
            pendingSave = Base64.decode(b64, Base64.DEFAULT)
            runOnUiThread { saver.launch(name) }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val loader = WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/_blob/", WebViewAssetLoader.PathHandler { p ->
                val name = p.trim('/')
                val f = File(blobDir(), name)
                if (idRe.matches(name) && f.exists()) {
                    WebResourceResponse("image/jpeg", null, f.inputStream())
                } else {
                    null
                }
            })
            .build()

        web = WebView(this)
        setContentView(web)
        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.setSupportZoom(false)
        s.cacheMode = WebSettings.LOAD_DEFAULT
        web.addJavascriptInterface(Bridge(), "AndroidBridge")

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val u = request.url
                if (u.host == "appassets.androidplatform.net") return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, u))
                } catch (e: Exception) {
                }
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                w: WebView,
                cb: ValueCallback<Array<Uri>>,
                p: FileChooserParams
            ): Boolean {
                chooserCb?.onReceiveValue(null)
                chooserCb = cb
                camUri = null
                val wantsImage = p.acceptTypes.any { it.startsWith("image") }
                val intent: Intent
                if (wantsImage) {
                    val get = Intent(Intent.ACTION_GET_CONTENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("image/*")
                    val extra = ArrayList<Intent>()
                    try {
                        val f = File(cacheDir, "cam_" + System.currentTimeMillis() + ".jpg")
                        val u = FileProvider.getUriForFile(this@MainActivity, "$packageName.fp", f)
                        camUri = u
                        val ci = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                            .putExtra(MediaStore.EXTRA_OUTPUT, u)
                            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        ci.clipData = ClipData.newRawUri("", u)
                        extra.add(ci)
                    } catch (e: Exception) {
                        camUri = null
                    }
                    intent = Intent.createChooser(get, "拍照或選擇訂單照片")
                        .putExtra(Intent.EXTRA_INITIAL_INTENTS, extra.toTypedArray())
                } else {
                    val get = Intent(Intent.ACTION_GET_CONTENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*")
                    intent = Intent.createChooser(get, "選擇備份檔")
                }
                return try {
                    chooser.launch(intent)
                    true
                } catch (e: Exception) {
                    chooserCb = null
                    cb.onReceiveValue(null)
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) {
                    web.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("https://appassets.androidplatform.net/assets/index.html")
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }
}
