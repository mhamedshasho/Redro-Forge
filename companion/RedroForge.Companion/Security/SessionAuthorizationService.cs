using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace RedroForge.Companion.Security;

public sealed class SessionAuthorizationService
{
    private static readonly TimeSpan MaximumGrantDuration = TimeSpan.FromMinutes(15);
    private readonly object _sync = new();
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
            WriteAudit("rejected-invalid-request", request?.SessionId ?? string.Empty, []);
            return null;
        }

        lock (_sync)
        {
            if (_grants.ContainsKey(request.SessionId))
            {
                WriteAudit("rejected-duplicate-session", request.SessionId, request.RequestedCapabilities);
                return null;
            }
        }

        var requested = request.RequestedCapabilities.OrderBy(value => value).ToArray();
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

        lock (_sync)
        {
            if (_grants.ContainsKey(request.SessionId))
            {
                WriteAudit("rejected-duplicate-session", request.SessionId, requested);
                return null;
            }

            WriteAudit("approved", request.SessionId, requested);
            _grants.Add(request.SessionId, grant);
        }

        return grant;
    }

    public bool IsAllowed(string sessionId, SessionCapability capability)
    {
        if (string.IsNullOrWhiteSpace(sessionId)) return false;

        lock (_sync)
        {
            if (!_grants.TryGetValue(sessionId, out var grant)) return false;

            if (!grant.IsValidAt(DateTimeOffset.UtcNow))
            {
                _grants.Remove(sessionId);
                TryWriteAudit("expired", sessionId, grant.Capabilities);
                return false;
            }

            return grant.Allows(capability, DateTimeOffset.UtcNow);
        }
    }

    public void Revoke(string sessionId, string reason = "local-stop")
    {
        if (string.IsNullOrWhiteSpace(sessionId)) return;

        lock (_sync)
        {
            if (!_grants.Remove(sessionId, out var grant)) return;
            TryWriteAudit(reason, sessionId, grant.Capabilities);
        }
    }

    public void RevokeAll()
    {
        lock (_sync)
        {
            foreach (var item in _grants.ToArray())
            {
                _grants.Remove(item.Key);
                TryWriteAudit("local-stop", item.Key, item.Value.Capabilities);
            }
        }
    }

    private static bool IsValidRequest(SessionRequest? request)
    {
        if (request is null) return false;
        if (string.IsNullOrWhiteSpace(request.SessionId) || request.SessionId.Length > 96) return false;
        if (request.SessionId.Any(character => char.IsControl(character))) return false;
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

        var line = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(entry) + Environment.NewLine);
        using var stream = new FileStream(_auditPath, FileMode.Append, FileAccess.Write, FileShare.Read);
        stream.Write(line);
        stream.Flush(true);
    }

    private void TryWriteAudit(string action, string sessionId, IEnumerable<SessionCapability> capabilities)
    {
        try { WriteAudit(action, sessionId, capabilities); }
        catch { }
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
