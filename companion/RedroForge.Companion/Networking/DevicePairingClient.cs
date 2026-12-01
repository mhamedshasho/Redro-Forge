using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace RedroForge.Companion.Networking;

public sealed class DevicePairingClient : IDisposable
{
    private readonly HttpClient _http;

    public DevicePairingClient(Uri serverBaseUri)
    {
        ArgumentNullException.ThrowIfNull(serverBaseUri);
        if (serverBaseUri.Scheme != Uri.UriSchemeHttps)
            throw new ArgumentException("The Forge server must use HTTPS.", nameof(serverBaseUri));
        _http = new HttpClient
        {
            BaseAddress = new Uri(serverBaseUri.AbsoluteUri.TrimEnd('/') + "/"),
            Timeout = TimeSpan.FromSeconds(12)
        };
    }

    public async Task<PairingStartResult> StartAsync(string deviceName, CancellationToken cancellationToken = default)
    {
        using var response = await _http.PostAsJsonAsync("api/device/pair/start", new { deviceName }, cancellationToken);
        using var document = await ReadResponseAsync(response, cancellationToken);
        var root = document.RootElement;
        return new PairingStartResult(
            root.GetProperty("pairingId").GetString() ?? throw new InvalidDataException("Missing pairing ID."),
            root.GetProperty("code").GetString() ?? throw new InvalidDataException("Missing pairing code."),
            root.GetProperty("pollSecret").GetString() ?? throw new InvalidDataException("Missing polling secret."),
            root.GetProperty("expiresInSeconds").GetInt32());
    }

    public async Task<PairingPollResult> GetStatusAsync(string pairingId, string pollSecret, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "api/device/pair/status?pairingId=" + Uri.EscapeDataString(pairingId));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", pollSecret);
        using var response = await _http.SendAsync(request, cancellationToken);
        using var document = await ReadResponseAsync(response, cancellationToken);
        var root = document.RootElement;
        var status = root.GetProperty("status").GetString() ?? "unknown";
        if (status == "pending") return new PairingPollResult(status, null, null);
        if (status != "paired") throw new InvalidDataException("The pairing server returned an unknown state.");
        return new PairingPollResult(
            status,
            root.GetProperty("deviceId").GetString(),
            root.GetProperty("deviceToken").GetString());
    }

    private static async Task<JsonDocument> ReadResponseAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var payload = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var message = "Forge pairing request failed: " + (int)response.StatusCode;
            try
            {
                using var error = JsonDocument.Parse(payload);
                if (error.RootElement.TryGetProperty("error", out var detail))
                    message = detail.GetString() ?? message;
            }
            catch (JsonException) { }
            throw new HttpRequestException(message, null, response.StatusCode);
        }
        return JsonDocument.Parse(payload);
    }

    public void Dispose() => _http.Dispose();
}

public sealed record PairingStartResult(string PairingId, string Code, string PollSecret, int ExpiresInSeconds);

public sealed record PairingPollResult(string Status, string? DeviceId, string? DeviceToken);
