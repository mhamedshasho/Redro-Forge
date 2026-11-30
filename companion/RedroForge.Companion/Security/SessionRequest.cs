namespace RedroForge.Companion.Security;

public sealed record SessionRequest(
    string SessionId,
    string DeviceLabel,
    IReadOnlySet<SessionCapability> RequestedCapabilities,
    DateTimeOffset ExpiresAt);
