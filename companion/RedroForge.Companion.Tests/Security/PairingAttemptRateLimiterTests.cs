using System.Net;
using RedroForge.Companion.Security;
using Xunit;

namespace RedroForge.Companion.Tests;

public sealed class PairingAttemptRateLimiterTests
{
    [Fact]
    public void LimitsEachAddressToTenAttemptsPerMinute()
    {
        var limiter = new PairingAttemptRateLimiter();
        var address = IPAddress.Parse("192.168.1.25");

        for (var attempt = 0; attempt < 10; attempt++)
            Assert.True(limiter.TryRegisterAttempt(address));

        Assert.False(limiter.TryRegisterAttempt(address));
    }

    [Fact]
    public void TracksDifferentAddressesIndependently()
    {
        var limiter = new PairingAttemptRateLimiter();

        for (var attempt = 0; attempt < 10; attempt++)
            Assert.True(limiter.TryRegisterAttempt(IPAddress.Parse("192.168.1.25")));

        Assert.True(limiter.TryRegisterAttempt(IPAddress.Parse("192.168.1.26")));
    }

    [Fact]
    public void ExpiredAttemptsAreRemovedAndAllowanceResets()
    {
        var clock = new ManualTimeProvider(DateTimeOffset.Parse("2026-12-01T10:00:00Z"));
        var limiter = new PairingAttemptRateLimiter(clock);
        var address = IPAddress.Parse("192.168.1.25");

        for (var attempt = 0; attempt < 10; attempt++)
            Assert.True(limiter.TryRegisterAttempt(address));

        Assert.False(limiter.TryRegisterAttempt(address));
        clock.Advance(TimeSpan.FromMinutes(1));

        Assert.True(limiter.TryRegisterAttempt(address));
    }

    [Fact]
    public void NormalizesIpv4MappedIpv6Addresses()
    {
        var limiter = new PairingAttemptRateLimiter();
        var ipv4 = IPAddress.Parse("192.168.1.25");
        var mapped = IPAddress.Parse("::ffff:192.168.1.25");

        for (var attempt = 0; attempt < 10; attempt++)
            Assert.True(limiter.TryRegisterAttempt(ipv4));

        Assert.False(limiter.TryRegisterAttempt(mapped));
    }

    private sealed class ManualTimeProvider : TimeProvider
    {
        private DateTimeOffset _utcNow;

        public ManualTimeProvider(DateTimeOffset utcNow)
        {
            _utcNow = utcNow;
        }

        public override DateTimeOffset GetUtcNow() => _utcNow;

        public void Advance(TimeSpan amount)
        {
            _utcNow = _utcNow.Add(amount);
        }
    }
}
