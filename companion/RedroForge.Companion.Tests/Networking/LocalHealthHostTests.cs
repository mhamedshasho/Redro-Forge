using System.Net;
using System.Net.Sockets;
using System.Text;
using RedroForge.Companion.Networking;
using Xunit;

namespace RedroForge.Companion.Tests;

public sealed class LocalHealthHostTests
{
    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("8.8.8.8")]
    [InlineData("169.254.10.20")]
    [InlineData("::1")]
    public async Task StartAsync_RejectsNonPrivateIpv4Addresses(string value)
    {
        await Assert.ThrowsAsync<ArgumentException>(() => LocalHealthHost.StartAsync(IPAddress.Parse(value)));
    }

    [Fact]
    public async Task HealthEndpoint_ReturnsDiagnosticOnlyResponse()
    {
        await using var host = await StartHostAsync();

        var response = await SendRequestAsync(host, "GET /health HTTP/1.1\r\nHost: redro-forge\r\n\r\n");

        Assert.StartsWith("HTTP/1.1 200 OK", response, StringComparison.Ordinal);
        Assert.Contains("local-diagnostic-only", response, StringComparison.Ordinal);
        Assert.DoesNotContain("token", response, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("credential", response, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("GET /pair HTTP/1.1")]
    [InlineData("POST /health HTTP/1.1")]
    [InlineData("DELETE /health HTTP/1.1")]
    [InlineData("BAD")]
    [InlineData("GET /health")]
    [InlineData("GET /health HTTP/2.0")]
    public async Task NonHealthOrNonGetRequests_AreRejected(string requestLine)
    {
        await using var host = await StartHostAsync();

        var response = await SendRequestAsync(host, requestLine + "\r\nHost: redro-forge\r\n\r\n");

        Assert.StartsWith("HTTP/1.1 404 Not Found", response, StringComparison.Ordinal);
    }

    [Fact]
    public async Task IncompleteRequest_TimesOutAndHostContinuesServing()
    {
        await using var host = await StartHostAsync();
        using (var client = new TcpClient())
        {
            await client.ConnectAsync(host.Address, host.Port);
            await client.GetStream().WriteAsync(Encoding.ASCII.GetBytes("GET /health HTTP/1.1"));

            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(6));
            var buffer = new byte[1];
            var count = await client.GetStream().ReadAsync(buffer, timeout.Token);
            Assert.Equal(0, count);
        }

        var response = await SendRequestAsync(host, "GET /health HTTP/1.1\r\nHost: redro-forge\r\n\r\n");
        Assert.StartsWith("HTTP/1.1 200 OK", response, StringComparison.Ordinal);
    }

    [Fact]
    public async Task DisposeAsync_StopsAcceptingConnections()
    {
        var host = await StartHostAsync();
        var address = host.Address;
        var port = host.Port;

        await host.DisposeAsync();
        await host.DisposeAsync();

        using var client = new TcpClient();
        await Assert.ThrowsAnyAsync<SocketException>(() => client.ConnectAsync(address, port));
    }

    private static async Task<LocalHealthHost> StartHostAsync()
    {
        var address = LocalHealthHost.GetPrivateLanAddresses().FirstOrDefault();
        Assert.NotNull(address);
        return await LocalHealthHost.StartAsync(address!);
    }

    private static async Task<string> SendRequestAsync(LocalHealthHost host, string request)
    {
        using var client = new TcpClient();
        await client.ConnectAsync(host.Address, host.Port);
        var stream = client.GetStream();
        await stream.WriteAsync(Encoding.ASCII.GetBytes(request));

        using var response = new MemoryStream();
        var buffer = new byte[1024];
        int count;
        while ((count = await stream.ReadAsync(buffer)) > 0)
            response.Write(buffer, 0, count);

        return Encoding.UTF8.GetString(response.ToArray());
    }
}
