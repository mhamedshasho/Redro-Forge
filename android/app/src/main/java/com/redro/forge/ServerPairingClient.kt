package com.redro.forge

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class ServerPairingClient(private val baseUrl: String) {
    init {
        require(baseUrl.startsWith("https://")) { "Pairing server must use HTTPS." }
    }

    fun claim(code: String, deviceName: String): String {
        require(code.matches(Regex("^\\d{8}$"))) { "Pairing code must contain 8 digits." }
        val connection = URL(baseUrl.trimEnd('/') + "/api/device/pair/claim").openConnection() as HttpURLConnection
        return try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 10000
            connection.readTimeout = 15000
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            val body = JSONObject().apply {
                put("code", code)
                put("deviceName", deviceName.take(80))
            }.toString().toByteArray(Charsets.UTF_8)
            connection.outputStream.use { it.write(body) }
            val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
            val json = JSONObject(stream?.bufferedReader()?.use { it.readText() } ?: "{}")
            require(connection.responseCode in 200..299 && json.optBoolean("ok", false)) {
                json.optString("error", "Server pairing failed")
            }
            json.getString("phoneToken")
        } finally {
            connection.disconnect()
        }
    }
}
