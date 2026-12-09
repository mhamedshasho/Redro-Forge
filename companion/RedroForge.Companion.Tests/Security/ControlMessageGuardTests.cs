using System.Text.Json;
using RedroForge.Companion.Security;
using Xunit;

namespace RedroForge.Companion.Tests.Security;

public sealed class ControlMessageGuardTests
{
    [Fact]
    public void AcceptsFreshMessageAndRejectsReplay()
    {
        var guard = new ControlMessageGuard();
        var message = JsonSerializer.Serialize(new
        {
            v = 1,
            type = "ping",
            sessionId = "session-123456",
            nonce = "nonce-1234567890",
            ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            payload = new { }
        });

        Assert.True(guard.TryAccept(message, out var accepted, out var error));
        Assert.Equal("", error);
        Assert.Equal("ping", accepted!.Type);
        Assert.False(guard.TryAccept(message, out _, out error));
        Assert.Equal("replayed_nonce", error);
    }

    [Fact]
    public void RejectsOldMessagesAndUnknownTypes()
    {
        var guard = new ControlMessageGuard();
        var old = JsonSerializer.Serialize(new
        {
            v = 1,
            type = "ping",
            sessionId = "session-123456",
            nonce = "nonce-old-123456",
            ts = DateTimeOffset.UtcNow.AddMinutes(-2).ToUnixTimeMilliseconds(),
            payload = new { }
        });
        var unknown = JsonSerializer.Serialize(new
        {
            v = 1,
            type = "shell",
            sessionId = "session-123456",
            nonce = "nonce-new-123456",
            ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            payload = new { }
        });

        Assert.False(guard.TryAccept(old, out _, out var oldError));
        Assert.Equal("timestamp_out_of_window", oldError);
        Assert.False(guard.TryAccept(unknown, out _, out _));
    }
}
