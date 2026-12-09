using System.Text.Json;
using RedroForge.Companion.Security;
using Xunit;

namespace RedroForge.Companion.Tests.Security;

public sealed class SafeCommandExecutorTests
{
    [Fact]
    public async Task UnknownCommandIsDeniedWithoutExecution()
    {
        var authorization = new SessionAuthorizationService();
        var executor = new SafeCommandExecutor(authorization);
        using var document = JsonDocument.Parse("{\"name\":\"shell.exec\"}");
        var envelope = new ControlEnvelope(
            1,
            "command",
            "session-123456",
            "nonce-command-123456",
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            document.RootElement.Clone());

        var result = await executor.ExecuteAsync(envelope);

        Assert.False(result.Ok);
        Assert.Equal("command_not_allowed", result.Reason);
    }

    [Fact]
    public async Task KnownCommandRequiresAnApprovedCapability()
    {
        var authorization = new SessionAuthorizationService();
        var executor = new SafeCommandExecutor(authorization);
        using var document = JsonDocument.Parse("{\"name\":\"machine.info\"}");
        var envelope = new ControlEnvelope(
            1,
            "command",
            "session-123456",
            "nonce-machine-123456",
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            document.RootElement.Clone());

        var result = await executor.ExecuteAsync(envelope);

        Assert.False(result.Ok);
        Assert.Equal("capability_not_granted", result.Reason);
    }
}
