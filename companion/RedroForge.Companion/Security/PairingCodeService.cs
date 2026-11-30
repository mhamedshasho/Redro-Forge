using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace RedroForge.Companion.Security;

public sealed record PairingCodeDisplay(string Code, DateTimeOffset ExpiresAt);

public sealed class PairingCodeService
{
    private static readonly TimeSpan ChallengeLifetime = TimeSpan.FromMinutes(2);
    private const int MaximumAttempts = 5;
    private readonly object _sync = new();
    private readonly Func<DateTimeOffset> _utcNow;
    private byte[]? _salt;
    private byte[]? _codeHash;
    private DateTimeOffset _expiresAt;
    private int _failedAttempts;

    public PairingCodeService(Func<DateTimeOffset>? utcNow = null)
    {
        _utcNow = utcNow ?? (() => DateTimeOffset.UtcNow);
    }

    public PairingCodeDisplay Create()
    {
        lock (_sync)
        {
            ClearChallenge();

            var code = RandomNumberGenerator.GetInt32(0, 100_000_000)
                .ToString("D8", CultureInfo.InvariantCulture);

            _salt = RandomNumberGenerator.GetBytes(32);
            _codeHash = HashCode(_salt, code);
            _expiresAt = _utcNow().Add(ChallengeLifetime);
            _failedAttempts = 0;

            return new PairingCodeDisplay(code, _expiresAt);
        }
    }

    public bool TryConsume(string? submittedCode)
    {
        lock (_sync)
        {
            if (_salt is null || _codeHash is null) return false;

            if (_utcNow() >= _expiresAt || _failedAttempts >= MaximumAttempts)
            {
                ClearChallenge();
                return false;
            }

            if (submittedCode is null || submittedCode.Length != 8 ||
                submittedCode.Any(character => character is < '0' or > '9'))
            {
                RegisterFailure();
                return false;
            }

            var candidateHash = HashCode(_salt, submittedCode);
            var matches = CryptographicOperations.FixedTimeEquals(_codeHash, candidateHash);
            CryptographicOperations.ZeroMemory(candidateHash);

            if (!matches)
            {
                RegisterFailure();
                return false;
            }

            ClearChallenge();
            return true;
        }
    }

    public void Revoke()
    {
        lock (_sync)
        {
            ClearChallenge();
        }
    }

    private void RegisterFailure()
    {
        _failedAttempts++;
        if (_failedAttempts >= MaximumAttempts)
            ClearChallenge();
    }

    private static byte[] HashCode(byte[] salt, string code)
    {
        var codeBytes = Encoding.ASCII.GetBytes(code);
        var input = new byte[salt.Length + codeBytes.Length];
        Buffer.BlockCopy(salt, 0, input, 0, salt.Length);
        Buffer.BlockCopy(codeBytes, 0, input, salt.Length, codeBytes.Length);
        var hash = SHA256.HashData(input);
        CryptographicOperations.ZeroMemory(codeBytes);
        CryptographicOperations.ZeroMemory(input);
        return hash;
    }

    private void ClearChallenge()
    {
        if (_salt is not null) CryptographicOperations.ZeroMemory(_salt);
        if (_codeHash is not null) CryptographicOperations.ZeroMemory(_codeHash);
        _salt = null;
        _codeHash = null;
        _expiresAt = DateTimeOffset.MinValue;
        _failedAttempts = 0;
    }
}
