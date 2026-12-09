using System.Net.Sockets;
using System.Net.Security;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using RedroForge.Companion.Networking;
using Xunit;

namespace RedroForge.Companion.Tests.Networking;

public sealed class LocalTlsHostTests
{
    [Fact]
    public async Task PrivateLanHost_ServesPairingReadyHealthOverPinnedTls()
    {
        var address = LocalHealthHost.GetPrivateLanAddresses().FirstOrDefault();
        if (address is null) return;

        await using var host = await LocalTlsHost.StartAsync(address);
        using var client = new TcpClient();
        await client.ConnectAsync(host.Address, host.Port);

        using var tls = new SslStream(client.GetStream(), false, (_, certificate, _, _) =>
        {
            if (certificate is null) return false;
            var actual = Convert.ToHexString(SHA256.HashData(certificate.GetRawCertData()));
            return CryptographicOperations.FixedTimeEquals(
                Encoding.ASCII.GetBytes(actual),
                Encoding.ASCII.GetBytes(host.FingerprintSha256));
        });

        try
        {
            await tls.AuthenticateAsClientAsync(new SslClientAuthenticationOptions
            {
                TargetHost = host.Address.ToString(),
                EnabledSslProtocols = SslProtocols.None
            });
        }
        catch (Exception ex) when (ex is IOException or AuthenticationException)
        {
            await Task.Delay(100);
            Assert.Fail($"TLS client handshake failed. Server diagnostic: {host.LastTlsError ?? "No server-side TLS exception was captured."} Client diagnostic: {ex}");
        }

        var request = Encoding.ASCII.GetBytes("GET /health HTTP/1.1\r\nHost: redro-forge\r\nConnection: close\r\n\r\n");
        await tls.WriteAsync(request);
        await tls.FlushAsync();

        using var reader = new StreamReader(tls, Encoding.UTF8, leaveOpen: true);
        var response = await reader.ReadToEndAsync();

        Assert.Contains("200 OK", response);
        Assert.Contains("pairing-ready", response);
        Assert.Contains("POST /pair", response);

        using var qr = JsonDocument.Parse(host.PairingQrPayload);
        Assert.Equal(1, qr.RootElement.GetProperty("v").GetInt32());
        Assert.Contains("/pair", qr.RootElement.GetProperty("endpoint").GetString());
        Assert.Equal(host.FingerprintSha256, qr.RootElement.GetProperty("fingerprint").GetString());
    }

    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("8.8.8.8")]
    [InlineData("169.254.1.1")]
    public async Task Host_RejectsNonPrivateLanAddresses(string value)
    {
        var address = System.Net.IPAddress.Parse(value);
        await Assert.ThrowsAsync<ArgumentException>(() => LocalTlsHost.StartAsync(address));
    }
}
