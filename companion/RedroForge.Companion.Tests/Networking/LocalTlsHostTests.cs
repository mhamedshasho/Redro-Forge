using System.Net.Sockets;
using System.Net.Security;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using RedroForge.Companion.Networking;
using Xunit;

namespace RedroForge.Companion.Tests.Networking;

public sealed class LocalTlsHostTests
{
    [Fact]
    public async Task PrivateLanHost_ServesHealthOnlyOverPinnedTls()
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

        using var responseTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var responseHeader = new List<byte>();
        var marker = new byte[4];
        while (responseHeader.Count < 8192)
        {
            var next = new byte[1];
            var read = await tls.ReadAsync(next, responseTimeout.Token);
            Assert.Equal(1, read);
            responseHeader.Add(next[0]);
            var count = responseHeader.Count;
            if (count >= 4 &&
                responseHeader[count - 4] == 13 &&
                responseHeader[count - 3] == 10 &&
                responseHeader[count - 2] == 13 &&
                responseHeader[count - 1] == 10)
                break;
        }

        var headerText = Encoding.ASCII.GetString(responseHeader.ToArray());
        var contentLengthLine = headerText.Split("\\r\\n")
            .First(line => line.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase));
        var contentLength = int.Parse(contentLengthLine.Split(':', 2)[1].Trim());
        var bodyBytes = new byte[contentLength];
        var offset = 0;
        while (offset < bodyBytes.Length)
        {
            var read = await tls.ReadAsync(bodyBytes.AsMemory(offset), responseTimeout.Token);
            Assert.True(read > 0, "TLS response ended before the complete body arrived.");
            offset += read;
        }

        var response = headerText + Encoding.UTF8.GetString(bodyBytes);
        Assert.Contains("200 OK", response);
        Assert.Contains("secure-diagnostic-only", response);
        Assert.DoesNotContain("pairing", response, StringComparison.OrdinalIgnoreCase);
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
