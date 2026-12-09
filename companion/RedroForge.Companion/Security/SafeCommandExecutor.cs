using System.Diagnostics;
using System.Text.Json;

namespace RedroForge.Companion.Security;

public sealed record CommandExecutionResult(bool Ok, string? Result = null, string? Reason = null)
{
    public static CommandExecutionResult Denied(string reason) => new(false, null, reason);
    public static CommandExecutionResult Success(string result) => new(true, result, null);
}

public sealed class SafeCommandExecutor
{
    private readonly SessionAuthorizationService _authorization;
    private readonly string _auditPath;

    public SafeCommandExecutor(SessionAuthorizationService authorization)
    {
        _authorization = authorization ?? throw new ArgumentNullException(nameof(authorization));
        var directory = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Redro", "Forge", "Logs");
        Directory.CreateDirectory(directory);
        _auditPath = Path.Combine(directory, "command-audit.jsonl");
    }

    public async Task<CommandExecutionResult> ExecuteAsync(
        ControlEnvelope envelope,
        CancellationToken cancellationToken = default)
    {
        if (envelope is null) throw new ArgumentNullException(nameof(envelope));

        try
        {
            var command = envelope.Payload.GetProperty("name").GetString() ?? string.Empty;
            var requiredCapability = command switch
            {
                "machine.info" => SessionCapability.ViewScreen,
                "power.shutdown" or "power.restart" => SessionCapability.PowerActions,
                _ => (SessionCapability?)null
            };

            if (requiredCapability is null)
                return Record(envelope, CommandExecutionResult.Denied("command_not_allowed"));
            if (!_authorization.IsAllowed(envelope.SessionId, requiredCapability.Value))
                return Record(envelope, CommandExecutionResult.Denied("capability_not_granted"));

            cancellationToken.ThrowIfCancellationRequested();
            var result = command switch
            {
                "machine.info" => CommandExecutionResult.Success(
                    $"{Environment.MachineName} · {Environment.OSVersion.VersionString}"),
                "power.shutdown" => await RunPowerCommandAsync("/s /t 0", cancellationToken),
                "power.restart" => await RunPowerCommandAsync("/r /t 0", cancellationToken),
                _ => CommandExecutionResult.Denied("command_not_allowed")
            };
            return Record(envelope, result);
        }
        catch (OperationCanceledException)
        {
            return Record(envelope, CommandExecutionResult.Denied("cancelled"));
        }
        catch (Exception)
        {
            return Record(envelope, CommandExecutionResult.Denied("command_failed"));
        }
    }

    private static async Task<CommandExecutionResult> RunPowerCommandAsync(
        string arguments,
        CancellationToken cancellationToken)
    {
        using var process = Process.Start(new ProcessStartInfo
        {
            FileName = "shutdown.exe",
            Arguments = arguments,
            UseShellExecute = false,
            CreateNoWindow = true
        });
        if (process is null) return CommandExecutionResult.Denied("process_start_failed");
        await process.WaitForExitAsync(cancellationToken);
        return process.ExitCode == 0
            ? CommandExecutionResult.Success("accepted")
            : CommandExecutionResult.Denied("power_command_failed");
    }

    private CommandExecutionResult Record(ControlEnvelope envelope, CommandExecutionResult result)
    {
        try
        {
            var entry = new
            {
                timestamp = DateTimeOffset.UtcNow,
                session = envelope.SessionId,
                nonce = envelope.Nonce,
                command = envelope.Payload.TryGetProperty("name", out var name) ? name.GetString() : null,
                ok = result.Ok,
                reason = result.Reason
            };
            File.AppendAllText(_auditPath, JsonSerializer.Serialize(entry) + Environment.NewLine);
        }
        catch
        {
            // Command outcome remains authoritative; audit failure must not execute a different command.
        }
        return result;
    }
}
