using System.Net;
using System.Net.Sockets;
using System.Net.Security;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;

namespace RedroForge.Companion.Networking;

public sealed class LocalTlsHost : IAsyncDisposable
{
    private readonly TcpListener _listener;
    private readonly X509Certificate2 _certificate;
    private readonly CancellationTokenSource _stop = new();
    private Task? _acceptLoop;
    private int _disposed;
    private string? _lastTlsError;

    private LocalTlsHost(IPAddress address, X509Certificate2 certificate)
    {
        Address = address;
        _certificate = certificate;
        _listener = new TcpListener(address, 0);
        FingerprintSha256 = Convert.ToHexString(SHA256.HashData(certificate.RawData));
    }

    public IPAddress Address { get; }
    public int Port { get; private set; }
    public string FingerprintSha256 { get; }
    public string? LastTlsError => Volatile.Read(ref _lastTlsError);
    public Uri HttpsUri => new($"https://{Address}:{Port}/health");

    public static async Task<LocalTlsHost> StartAsync(IPAddress address, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(address);
        if (!IsPrivateIpv4(address))
            throw new ArgumentException("Only a private RFC1918 IPv4 LAN address is allowed.", nameof(address));

        var certificate = CreateCertificate(address);
        var host = new LocalTlsHost(address, certificate);
        try
        {
            host._listener.Start(8);
            host.Port = ((IPEndPoint)host._listener.LocalEndpoint).Port;
            host._acceptLoop = host.AcceptLoopAsync(host._stop.Token);
            cancellationToken.ThrowIfCancellationRequested();
            await Task.Yield();
            return host;
        }
        catch
        {
            await host.DisposeAsync();
            throw;
        }
    }

    private static X509Certificate2 CreateCertificate(IPAddress address)
    {
        using var key = RSA.Create(2048);
        var request = new CertificateRequest(
            "CN=Redro Forge Local Companion",
            key,
            HashAlgorithmName.SHA256,
            RSASignaturePadding.Pkcs1);

        request.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
        request.CertificateExtensions.Add(new X509KeyUsageExtension(
            X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyEncipherment, true));
        request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(
            new OidCollection { new("1.3.6.1.5.5.7.3.1") }, true));

        var san = new SubjectAlternativeNameBuilder();
        san.AddIpAddress(address);
        request.CertificateExtensions.Add(san.Build());
        request.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(request.PublicKey, false));

        using var generated = request.CreateSelfSigned(
            DateTimeOffset.UtcNow.AddMinutes(-2),
            DateTimeOffset.UtcNow.AddDays(30));
        var exported = generated.Export(X509ContentType.Pfx);
        try
        {
            return new X509Certificate2(
                exported,
                (string?)null,
                X509KeyStorageFlags.EphemeralKeySet | X509KeyStorageFlags.Exportable);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(exported);
        }
    }

    private async Task AcceptLoopAsync(CancellationToken cancellationToken)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            TcpClient client;
            try
            {
                client = await _listener.AcceptTcpClientAsync(cancellationToken);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                break;
            }
            catch (ObjectDisposedException) when (cancellationToken.IsCancellationRequested)
            {
                break;
            }
            catch (SocketException) when (cancellationToken.IsCancellationRequested)
            {
                break;
            }

            await HandleClientSafelyAsync(client, cancellationToken);
        }
    }

    private async Task HandleClientSafelyAsync(TcpClient client, CancellationToken serverCancellation)
    {
        using (client)
        using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(serverCancellation))
        {
            timeout.CancelAfter(TimeSpan.FromSeconds(5));
            try
            {
                await using var tls = new SslStream(client.GetStream(), leaveInnerStreamOpen: false);
                await tls.AuthenticateAsServerAsync(new SslServerAuthenticationOptions
                {
                    ServerCertificate = _certificate,
                    EnabledSslProtocols = SslProtocols.None,
                    ClientCertificateRequired = false,
                    CertificateRevocationCheckMode = X509RevocationMode.NoCheck
                }, timeout.Token);

                await HandleRequestAsync(tls, timeout.Token);
            }
            catch (Exception ex) when (ex is IOException or SocketException or AuthenticationException or OperationCanceledException or CryptographicException or ObjectDisposedException)
            {
                if (ex is not OperationCanceledException && ex is not ObjectDisposedException)
                {
                    Volatile.Write(ref _lastTlsError, ex.ToString());
                    Console.Error.WriteLine($"Redro Forge local TLS diagnostic: {ex}");
                }
            }
        }
    }

    private static async Task HandleRequestAsync(Stream stream, CancellationToken cancellationToken)
    {
        var requestHead = new StringBuilder(512);
        var one = new byte[1];
        var headerEnded = false;

        while (requestHead.Length < 8192)
        {
            var count = await stream.ReadAsync(one, cancellationToken);
            if (count == 0) return;

            requestHead.Append((char)one[0]);
            if (requestHead.Length >= 4 &&
                requestHead.ToString().EndsWith("\r\n\r\n", StringComparison.Ordinal))
            {
                headerEnded = true;
                break;
            }
        }

        var requestLines = requestHead.ToString().Split("\r\n", StringSplitOptions.None);
        var parts = requestLines[0].Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var ok = headerEnded && parts.Length == 3 && parts[0] == "GET" &&
                 parts[1] == "/health" &&
                 parts[2].StartsWith("HTTP/1.", StringComparison.Ordinal);
        var body = ok
            ? JsonSerializer.Serialize(new { ok = true, service = "Redro Forge Local TLS", mode = "secure-diagnostic-only" })
            : JsonSerializer.Serialize(new { ok = false, error = "not_found" });
        var bodyBytes = Encoding.UTF8.GetBytes(body);
        var status = ok ? "200 OK" : "404 Not Found";
        var header = Encoding.ASCII.GetBytes(
            $"HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {bodyBytes.Length}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
        await stream.WriteAsync(header, cancellationToken);
        await stream.WriteAsync(bodyBytes, cancellationToken);
        await stream.FlushAsync(cancellationToken);
    }

    private static bool IsPrivateIpv4(IPAddress address)
    {
        if (address.AddressFamily != AddressFamily.InterNetwork) return false;
        var bytes = address.GetAddressBytes();
        return bytes[0] == 10 ||
               (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31) ||
               (bytes[0] == 192 && bytes[1] == 168);
    }

    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _disposed, 1) != 0) return;

        _stop.Cancel();
        _listener.Stop();
        if (_acceptLoop is not null)
        {
            try { await _acceptLoop; }
            catch (OperationCanceledException) { }
        }
        _certificate.Dispose();
        _stop.Dispose();
    }
}
