using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace RedroForge.Companion.Security;

public sealed class SessionAuthorizationService
{
    private static readonly TimeSpan MaximumGrantDuration = TimeSpan.FromMinutes(15);
    private readonly Dictionary<string, SessionGrant> _grants = new(StringComparer.Ordinal);
    private readonly string _auditPath;

    public SessionAuthorizationService()
    {
        var directory = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Redro", "Forge", "Logs");
        Directory.CreateDirectory(directory);
        _auditPath = Path.Combine(directory, "session-audit.jsonl");
    }

    public SessionGrant? RequestLocalApproval(SessionRequest request, IWin32Window owner)
    {
        if (!IsValidRequest(request))
        {
            WriteAudit("rejected-invalid-request", request.SessionId, []);
            return null;
        }

        var requested = request.RequestedCapabilities
            .OrderBy(value => value)
            .ToArray();

        var scopeText = string.Join(Environment.NewLine, requested.Select(Describe));
        var device = SanitizeLabel(request.DeviceLabel);
        var prompt = $"طلب جهاز: {device}{Environment.NewLine}{Environment.NewLine}" +
                     $"الصلاحيات المطلوبة:{Environment.NewLine}{scopeText}{Environment.NewLine}{Environment.NewLine}" +
                     "ستكون الموافقة صالحة لمدة لا تتجاوز 15 دقيقة. يمكنك إيقاف الجلسة من هذا الكمبيوتر. هل تسمح؟";

        var answer = MessageBox.Show(
            owner,
            prompt,
            "REDRO FORGE · موافقة جلسة",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2);

        if (answer != DialogResult.Yes)
        {
            WriteAudit("rejected", request.SessionId, requested);
            return null;
        }

        var now = DateTimeOffset.UtcNow;
        var expiresAt = new[] { request.ExpiresAt, now.Add(MaximumGrantDuration) }.Min();
        if (expiresAt <= now)
        {
            WriteAudit("expired-before-approval", request.SessionId, requested);
            return null;
        }

        var grant = new SessionGrant(
            request.SessionId,
            device,
            new HashSet<SessionCapability>(requested),
            expiresAt);

        _grants[request.SessionId] = grant;
        WriteAudit("approved", request.SessionId, requested);
        return grant;
    }

    public bool IsAllowed(string sessionId, SessionCapability capability)
    {
        if (!_grants.TryGetValue(sessionId, out var grant)) return false;
        if (!grant.IsValidAt(DateTimeOffset.UtcNow))
        {
            Revoke(sessionId, "expired");
            return false;
        }
        return grant.Allows(capability, DateTimeOffset.UtcNow);
    }

    public void Revoke(string sessionId, string reason = "local-stop")
    {
        if (!_grants.Remove(sessionId, out var grant)) return;
        WriteAudit(reason, sessionId, grant.Capabilities);
    }

    public void RevokeAll()
    {
        foreach (var sessionId in _grants.Keys.ToArray())
            Revoke(sessionId);
    }

    private static bool IsValidRequest(SessionRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.SessionId) || request.SessionId.Length > 96) return false;
        if (string.IsNullOrWhiteSpace(request.DeviceLabel) || request.DeviceLabel.Length > 80) return false;
        if (request.RequestedCapabilities is null || request.RequestedCapabilities.Count is < 1 or > 3) return false;
        return request.RequestedCapabilities.All(capability => Enum.IsDefined(capability));
    }

    private void WriteAudit(string action, string sessionId, IEnumerable<SessionCapability> capabilities)
    {
        var entry = new
        {
            timestamp = DateTimeOffset.UtcNow,
            action,
            session = ShortSessionId(sessionId),
            capabilities = capabilities.Select(value => value.ToString()).OrderBy(value => value).ToArray()
        };

        var line = JsonSerializer.Serialize(entry) + Environment.NewLine;
        File.AppendAllText(_auditPath, line, Encoding.UTF8);
    }

    private static string ShortSessionId(string value)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(value ?? string.Empty));
        return Convert.ToHexString(bytes.AsSpan(0, 6));
    }

    private static string SanitizeLabel(string value)
    {
        var cleaned = new string(value.Where(character => !char.IsControl(character)).Take(60).ToArray());
        return string.IsNullOrWhiteSpace(cleaned) ? "جهاز غير معروف" : cleaned;
    }

    private static string Describe(SessionCapability capability) => capability switch
    {
        SessionCapability.ViewScreen => "عرض الشاشة",
        SessionCapability.ControlInput => "التحكم بالماوس ولوحة المفاتيح",
        SessionCapability.PowerActions => "أوامر الطاقة (إيقاف/إعادة تشغيل)",
        _ => "صلاحية غير معروفة"
    };
}
