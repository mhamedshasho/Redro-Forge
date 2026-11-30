namespace RedroForge.Companion.Security;

public sealed record SessionGrant(
    string SessionId,
    string DeviceLabel,
    IReadOnlySet<SessionCapability> Capabilities,
    DateTimeOffset ExpiresAt)
{
    public bool IsValidAt(DateTimeOffset now) => now < ExpiresAt;
    public bool Allows(SessionCapability capability, DateTimeOffset now) =>
        IsValidAt(now) && Capabilities.Contains(capability);
}
