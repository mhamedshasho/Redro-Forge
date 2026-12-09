using System.Text.Json;

namespace RedroForge.Companion.Security;

public sealed record ControlEnvelope(
    int Version,
    string Type,
    string SessionId,
    string Nonce,
    long TimestampUnixMs,
    JsonElement Payload);

public sealed class ControlMessageGuard
{
    private static readonly TimeSpan ClockSkew = TimeSpan.FromMinutes(1);
    private readonly object _sync = new();
    private readonly Dictionary<string, DateTimeOffset> _seenNonces = new(StringComparer.Ordinal);

    public bool TryAccept(string payload, out ControlEnvelope? message, out string error)
    {
        message = null;
        error = "invalid_message";
        if (string.IsNullOrWhiteSpace(payload) || payload.Length > 64 * 1024) return false;

        try
        {
            using var document = JsonDocument.Parse(payload);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object || root.GetProperty("v").GetInt32() != 1) return false;
            var type = root.GetProperty("type").GetString() ?? "";
            var sessionId = root.GetProperty("sessionId").GetString() ?? "";
            var nonce = root.GetProperty("nonce").GetString() ?? "";
            var timestamp = root.GetProperty("ts").GetInt64();
            if (type is not ("ping" or "session_request" or "command" or "command_result")) return false;
            if (sessionId.Length is < 8 or > 96 || sessionId.Any(char.IsControl)) return false;
            if (nonce.Length is < 16 or > 128 || nonce.Any(char.IsWhiteSpace)) return false;
            var now = DateTimeOffset.UtcNow;
            var messageTime = DateTimeOffset.FromUnixTimeMilliseconds(timestamp);
            if (messageTime < now - ClockSkew || messageTime > now + ClockSkew) { error = "timestamp_out_of_window"; return false; }

            lock (_sync)
            {
                Cleanup(now);
                if (_seenNonces.ContainsKey(nonce)) { error = "replayed_nonce"; return false; }
                _seenNonces[nonce] = messageTime;
            }

            var body = root.TryGetProperty("payload", out var payloadElement)
                ? payloadElement.Clone()
                : JsonDocument.Parse("{}").RootElement.Clone();
            message = new ControlEnvelope(1, type, sessionId, nonce, timestamp, body);
            error = "";
            return true;
        }
        catch (Exception) { return false; }
    }

    private void Cleanup(DateTimeOffset now)
    {
        foreach (var item in _seenNonces.Where(item => now - item.Value > ClockSkew).ToArray())
            _seenNonces.Remove(item.Key);
        if (_seenNonces.Count > 2048)
        {
            foreach (var item in _seenNonces.OrderBy(item => item.Value).Take(_seenNonces.Count - 2048).ToArray())
                _seenNonces.Remove(item.Key);
        }
    }
}
