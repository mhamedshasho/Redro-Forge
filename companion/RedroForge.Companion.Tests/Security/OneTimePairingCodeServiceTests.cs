using RedroForge.Companion.Security;
using Xunit;

namespace RedroForge.Companion.Tests;

public sealed class OneTimePairingCodeServiceTests
{
    [Fact]
    public void CreatedCode_IsEightDigits_AndCanOnlyBeConsumedOnce()
    {
        var service = new OneTimePairingCodeService();

        var code = service.CreateCode();

        Assert.Matches("^[0-9]{8}$", code);
        Assert.True(service.TryConsume(code));
        Assert.False(service.TryConsume(code));
    }

    [Fact]
    public void FiveFailedAttempts_InvalidateTheCode()
    {
        var service = new OneTimePairingCodeService();
        var code = service.CreateCode();
        var wrongCode = code[0] == '0' ? "1" + code[1..] : "0" + code[1..];

        for (var attempt = 0; attempt < 5; attempt++)
            Assert.False(service.TryConsume(wrongCode));

        Assert.False(service.TryConsume(code));
    }

    [Fact]
    public void ExpiredCode_CannotBeConsumed()
    {
        var clock = new ManualTimeProvider(DateTimeOffset.Parse("2026-12-01T10:00:00Z"));
        var service = new OneTimePairingCodeService(clock);
        var code = service.CreateCode();

        clock.Advance(TimeSpan.FromMinutes(2).Add(TimeSpan.FromMilliseconds(1)));

        Assert.False(service.TryConsume(code));
    }

    [Fact]
    public void Revoke_InvalidatesTheCurrentCode()
    {
        var service = new OneTimePairingCodeService();
        var code = service.CreateCode();

        service.Revoke();

        Assert.False(service.TryConsume(code));
    }

    [Fact]
    public void CreatingANewCode_InvalidatesThePreviousCode()
    {
        var service = new OneTimePairingCodeService();
        var previous = service.CreateCode();

        var current = service.CreateCode();

        Assert.False(service.TryConsume(previous));
        Assert.True(service.TryConsume(current));
    }

    [Fact]
    public async Task ConcurrentRedemption_AllowsExactlyOneSuccessfulConsumer()
    {
        var service = new OneTimePairingCodeService();
        var code = service.CreateCode();

        var attempts = Enumerable.Range(0, 20)
            .Select(_ => Task.Run(() => service.TryConsume(code)));
        var results = await Task.WhenAll(attempts);

        Assert.Single(results.Where(result => result));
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
