using System.Net;

namespace RedroForge.Companion.Security;

public sealed class PairingAttemptRateLimiter
{
    private static readonly TimeSpan Window = TimeSpan.FromMinutes(1);
    private const int MaximumAttemptsPerAddress = 10;
    private const int MaximumTrackedAddresses = 256;
    private readonly object _sync = new();
    private readonly Dictionary<IPAddress, Queue<DateTimeOffset>> _attempts = new();
    private readonly TimeProvider _timeProvider;

    public PairingAttemptRateLimiter(TimeProvider? timeProvider = null)
    {
        _timeProvider = timeProvider ?? TimeProvider.System;
    }

    public bool TryRegisterAttempt(IPAddress remoteAddress)
    {
        ArgumentNullException.ThrowIfNull(remoteAddress);
        var address = remoteAddress.IsIPv4MappedToIPv6 ? remoteAddress.MapToIPv4() : remoteAddress;
        var now = _timeProvider.GetUtcNow();

        lock (_sync)
        {
            PruneExpired(now);

            if (!_attempts.TryGetValue(address, out var timestamps))
            {
                if (_attempts.Count >= MaximumTrackedAddresses) return false;
                timestamps = new Queue<DateTimeOffset>();
                _attempts.Add(address, timestamps);
            }

            if (timestamps.Count >= MaximumAttemptsPerAddress) return false;

            timestamps.Enqueue(now);
            return true;
        }
    }

    private void PruneExpired(DateTimeOffset now)
    {
        foreach (var entry in _attempts.ToArray())
        {
            while (entry.Value.Count > 0 && now - entry.Value.Peek() >= Window)
                entry.Value.Dequeue();

            if (entry.Value.Count == 0)
                _attempts.Remove(entry.Key);
        }
    }
}
