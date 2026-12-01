using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;

namespace RedroForge.Companion.Networking;

public sealed class LocalHealthHost : IAsyncDisposable
{
    private readonly TcpListener _listener;
    private readonly CancellationTokenSource _stop = new();
    private Task? _acceptLoop;
    private int _disposed;

    private LocalHealthHost(IPAddress address)
    {
        Address = address;
        _listener = new TcpListener(address, 0);
    }

    public IPAddress Address { get; }
    public int Port { get; private set; }
    public Uri HealthUri => new($"http://{Address}:{Port}/health");

    public static IReadOnlyList<IPAddress> GetPrivateLanAddresses()
    {
        return NetworkInterface.GetAllNetworkInterfaces()
            .Where(item => item.OperationalStatus == OperationalStatus.Up &&
                           item.NetworkInterfaceType != NetworkInterfaceType.Loopback &&
                           item.NetworkInterfaceType != NetworkInterfaceType.Tunnel)
            .SelectMany(item => item.GetIPProperties().UnicastAddresses)
            .Select(item => item.Address)
            .Where(IsPrivateIpv4)
            .Distinct()
            .OrderBy(address => address.ToString(), StringComparer.Ordinal)
            .ToArray();
    }

    public static async Task<LocalHealthHost> StartAsync(IPAddress address, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(address);
        if (!IsPrivateIpv4(address))
            throw new ArgumentException("Only a private IPv4 LAN address is allowed.", nameof(address));

        var host = new LocalHealthHost(address);
        try
        {
            host._listener.Start(8);
            host.Port = ((IPEndPoint)host._listener.LocalEndpoint).Port;
            host._acceptLoop = host.AcceptLoopAsync(host._stop.Token);
            await Task.Yield();
            cancellationToken.ThrowIfCancellationRequested();
            return host;
        }
        catch
        {
            await host.DisposeAsync();
            throw;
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

            using (client)
            using (var requestTimeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken))
            {
                requestTimeout.CancelAfter(TimeSpan.FromSeconds(3));
                try
                {
                    await HandleClientAsync(client, requestTimeout.Token);
                }
                catch (Exception ex) when (ex is IOException or SocketException or OperationCanceledException)
                {
                }
            }
        }
    }

    private static async Task HandleClientAsync(TcpClient client, CancellationToken cancellationToken)
    {
        var stream = client.GetStream();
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
            ? JsonSerializer.Serialize(new { ok = true, service = "Redro Forge Local Health", mode = "local-diagnostic-only" })
            : JsonSerializer.Serialize(new { ok = false, error = "not_found" });
        var bodyBytes = Encoding.UTF8.GetBytes(body);
        var status = ok ? "200 OK" : "404 Not Found";
        var header = Encoding.ASCII.GetBytes($"HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {bodyBytes.Length}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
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
        _stop.Dispose();
    }
}
