package com.redro.forge

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class ControlApiClient(
    private val baseUrl: String,
    private val phoneToken: String
) {
    init {
        require(baseUrl.startsWith("https://")) { "Control server must use HTTPS." }
        require(phoneToken.length >= 40) { "Phone credential is invalid." }
    }

    fun requestSession(capabilities: List<String>, deviceLabel: String): SessionResponse {
        val payload = JSONObject().apply {
            put("capabilities", JSONArray(capabilities))
            put("deviceLabel", deviceLabel.take(80))
        }
        val response = post("/api/control/session-request", payload)
        return SessionResponse(
            ok = response.optBoolean("ok", false),
            sessionId = response.optString("sessionId").takeIf { it.isNotBlank() },
            granted = response.optJSONArray("granted")?.let { array ->
                (0 until array.length()).map { array.optString(it) }
            } ?: emptyList(),
            error = response.optString("error").takeIf { it.isNotBlank() }
                ?: response.optString("reason").takeIf { it.isNotBlank() }
        )
    }

    fun executeCommand(sessionId: String, name: String): CommandResponse {
        val payload = JSONObject().apply {
            put("sessionId", sessionId)
            put("name", name)
        }
        val response = post("/api/control/command", payload)
        return CommandResponse(
            ok = response.optBoolean("ok", false),
            result = response.optString("result").takeIf { it.isNotBlank() },
            error = response.optString("error").takeIf { it.isNotBlank() }
                ?: response.optString("reason").takeIf { it.isNotBlank() }
        )
    }

    private fun post(path: String, body: JSONObject): JSONObject {
        val normalized = baseUrl.trimEnd('/')
        val connection = URL(normalized + path).openConnection() as HttpURLConnection
        return try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 10000
            connection.readTimeout = 30000
            connection.doOutput = true
            connection.setRequestProperty("Authorization", "Bearer $phoneToken")
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            JSONObject(text)
        } finally {
            connection.disconnect()
        }
    }

    data class SessionResponse(
        val ok: Boolean,
        val sessionId: String?,
        val granted: List<String>,
        val error: String?
    )

    data class CommandResponse(
        val ok: Boolean,
        val result: String?,
        val error: String?
    )
}
