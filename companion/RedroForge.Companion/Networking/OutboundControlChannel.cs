using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using RedroForge.Companion.Security;

namespace RedroForge.Companion.Networking;

public enum ControlChannelState
{
    Stopped,
    Connecting,
    Connected,
    Reconnecting,
    Offline,
    Faulted
}

public sealed class ControlChannelStatusEventArgs : EventArgs
{
    public ControlChannelStatusEventArgs(ControlChannelState state, string message)
    {
        State = state;
        Message = message;
    }

    public ControlChannelState State { get; }
    public string Message { get; }
}

public sealed class OutboundControlChannel : IAsyncDisposable
{
    private readonly Uri _endpoint;
    private readonly Func<CancellationToken, Task<string?>> _credentialProvider;
    private readonly Func<SessionRequest, CancellationToken, Task<SessionGrant?>>? _sessionApproval;
    private readonly Func<ControlEnvelope, CancellationToken, Task<CommandExecutionResult>>? _commandHandler;
    private readonly SemaphoreSlim _lifecycleGate = new(1, 1);
    private CancellationTokenSource? _runCancellation;
    private Task? _runTask;
    private volatile ControlChannelState _state = ControlChannelState.Stopped;
    private readonly ControlMessageGuard _messageGuard = new();

    public OutboundControlChannel(
        Uri endpoint,
        Func<CancellationToken, Task<string?>> credentialProvider,
        Func<SessionRequest, CancellationToken, Task<SessionGrant?>>? sessionApproval = null,
        Func<ControlEnvelope, CancellationToken, Task<CommandExecutionResult>>? commandHandler = null)
    {
        if (endpoint is null) throw new ArgumentNullException(nameof(endpoint));
        if (endpoint.Scheme != Uri.UriSchemeWss)
            throw new ArgumentException("The control endpoint must use secure WSS.", nameof(endpoint));

        _endpoint = endpoint;
        _credentialProvider = credentialProvider ?? throw new ArgumentNullException(nameof(credentialProvider));
        _sessionApproval = sessionApproval;
        _commandHandler = commandHandler;
    }

    public event EventHandler<ControlChannelStatusEventArgs>? StatusChanged;

    public ControlChannelState State => _state;

    public async Task StartAsync(CancellationToken cancellationToken = default)
    {
        await _lifecycleGate.WaitAsync(cancellationToken);
        try
        {
            if (_runTask is { IsCompleted: false }) return;
            _runCancellation?.Dispose();
            _runCancellation = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            _runTask = RunAsync(_runCancellation.Token);
        }
        finally
        {
            _lifecycleGate.Release();
        }
    }

    public async Task StopAsync(CancellationToken cancellationToken = default)
    {
        await _lifecycleGate.WaitAsync(cancellationToken);
        try
        {
            if (_runCancellation is null) return;
            _runCancellation.Cancel();
            var task = _runTask;
            if (task is not null)
            {
                try { await task.WaitAsync(cancellationToken); }
                catch (OperationCanceledException) { }
                catch (WebSocketException) { }
            }

            _runCancellation.Dispose();
            _runCancellation = null;
            _runTask = null;
            SetState(ControlChannelState.Stopped, "Connection stopped");
        }
        finally
        {
            _lifecycleGate.Release();
        }
    }

    private async Task RunAsync(CancellationToken cancellationToken)
    {
        var attempt = 0;
        while (!cancellationToken.IsCancellationRequested)
        {
            using var socket = new ClientWebSocket();
            try
            {
                SetState(attempt == 0 ? ControlChannelState.Connecting : ControlChannelState.Reconnecting,
                    attempt == 0 ? "Connecting securely" : "Restoring secure connection");

                var credential = await _credentialProvider(cancellationToken);
                if (string.IsNullOrWhiteSpace(credential))
                {
                    SetState(ControlChannelState.Offline, "Pair this PC with your account to connect");
                    await Task.Delay(TimeSpan.FromSeconds(15), cancellationToken);
                    continue;
                }

                socket.Options.SetRequestHeader("Authorization", "Bearer " + credential);
                socket.Options.KeepAliveInterval = TimeSpan.FromSeconds(25);

                await socket.ConnectAsync(_endpoint, cancellationToken);
                attempt = 0;
                SetState(ControlChannelState.Connected, "Secure connection established");

                await ReceiveUntilClosedAsync(socket, cancellationToken);
                if (!cancellationToken.IsCancellationRequested)
                    throw new WebSocketException("The remote service closed the connection.");
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex) when (ex is WebSocketException or HttpRequestException or IOException or
                                       InvalidOperationException or TaskCanceledException)
            {
                attempt = Math.Min(attempt + 1, 8);
                SetState(ControlChannelState.Reconnecting, "Connection unavailable; retrying automatically");
                var baseSeconds = Math.Min(60, Math.Pow(2, attempt));
                var jitter = Random.Shared.NextDouble() * 2.5;
                await Task.Delay(TimeSpan.FromSeconds(baseSeconds + jitter), cancellationToken);
            }
        }
    }

    private async Task ReceiveUntilClosedAsync(ClientWebSocket socket, CancellationToken cancellationToken)
    {
        var buffer = new byte[16 * 1024];
        while (socket.State == WebSocketState.Open && !cancellationToken.IsCancellationRequested)
        {
            using var message = new MemoryStream();
            WebSocketReceiveResult result;
            do
            {
                result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), cancellationToken);
                if (result.MessageType == WebSocketMessageType.Close)
                    return;

                if (result.MessageType != WebSocketMessageType.Text)
                    throw new WebSocketException("Only text control frames are accepted.");

                if (message.Length + result.Count > 64 * 1024)
                    throw new WebSocketException("Control frame exceeds the permitted size.");

                message.Write(buffer, 0, result.Count);
            }
            while (!result.EndOfMessage);

            var payload = Encoding.UTF8.GetString(message.ToArray());
            if (!_messageGuard.TryAccept(payload, out var envelope, out var error))
                throw new WebSocketException("Invalid control message: " + error);
            if (envelope?.Type == "ping")
            {
                await SendResultAsync(socket, envelope, new { ok = true, replyTo = envelope.Nonce }, cancellationToken);
            }
            else if (envelope?.Type == "session_request")
            {
                var request = ParseSessionRequest(envelope);
                var grant = request is not null && _sessionApproval is not null
                    ? await _sessionApproval(request, cancellationToken)
                    : null;
                await SendResultAsync(socket, envelope, new
                {
                    ok = grant is not null,
                    granted = grant?.Capabilities.Select(capability => capability.ToString()).ToArray() ?? [],
                    expiresAt = grant?.ExpiresAt,
                    reason = request is null ? "invalid_session_request" :
                        _sessionApproval is null ? "local_approval_unavailable" :
                        grant is null ? "local_approval_denied" : null,
                    replyTo = envelope.Nonce
                }, cancellationToken);
            }
            else if (envelope?.Type == "command")
            {
                var executionResult = _commandHandler is null
                    ? CommandExecutionResult.Denied("command_execution_not_enabled")
                    : await _commandHandler(envelope, cancellationToken);
                await SendResultAsync(socket, envelope, new
                {
                    ok = executionResult.Ok,
                    result = executionResult.Result,
                    reason = executionResult.Reason,
                    replyTo = envelope.Nonce
                }, cancellationToken);
            }
        }
    }

    private static SessionRequest? ParseSessionRequest(ControlEnvelope envelope)
    {
        try
        {
            var payload = envelope.Payload;
            var capabilities = payload.GetProperty("capabilities").EnumerateArray()
                .Select(value => Enum.Parse<SessionCapability>(value.GetString() ?? string.Empty, true))
                .ToHashSet();
            var deviceLabel = payload.GetProperty("deviceLabel").GetString() ?? string.Empty;
            var expiresAt = payload.GetProperty("expiresAt").GetDateTimeOffset();
            return new SessionRequest(envelope.SessionId, deviceLabel, capabilities, expiresAt);
        }
        catch (Exception) { return null; }
    }

    private static async Task SendResultAsync(
        ClientWebSocket socket,
        ControlEnvelope request,
        object payload,
        CancellationToken cancellationToken)
    {
        var response = JsonSerializer.Serialize(new
        {
            v = 1,
            type = "command_result",
            sessionId = request.SessionId,
            nonce = Convert.ToBase64String(Guid.NewGuid().ToByteArray()).TrimEnd('=').Replace('+', '-').Replace('/', '_'),
            ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            payload
        });
        var responseBytes = Encoding.UTF8.GetBytes(response);
        await socket.SendAsync(new ArraySegment<byte>(responseBytes), WebSocketMessageType.Text, true, cancellationToken);
    }

    private void SetState(ControlChannelState state, string message)
    {
        _state = state;
        StatusChanged?.Invoke(this, new ControlChannelStatusEventArgs(state, message));
    }

    public async ValueTask DisposeAsync()
    {
        await StopAsync();
        _lifecycleGate.Dispose();
    }
}
