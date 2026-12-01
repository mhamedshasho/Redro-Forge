using System.Security.Cryptography;
using System.Text;

namespace RedroForge.Companion.Security;

public sealed class OneTimePairingCodeService
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(2);
    private const int MaximumAttempts = 5;
    private readonly object _sync = new();
    private readonly TimeProvider _timeProvider;

    public OneTimePairingCodeService(TimeProvider? timeProvider = null)
    {
        _timeProvider = timeProvider ?? TimeProvider.System;
    }
    private byte[]? _salt;
    private byte[]? _hash;
    private DateTimeOffset _expiresAt;
    private int _failedAttempts;

    public string CreateCode()
    {
        var code = RandomNumberGenerator.GetInt32(0, 100_000_000).ToString("D8");
        var salt = RandomNumberGenerator.GetBytes(32);
        var hash = Hash(code, salt);

        lock (_sync)
        {
            ClearUnsafe();
            _salt = salt;
            _hash = hash;
            _expiresAt = _timeProvider.GetUtcNow().Add(Lifetime);
            _failedAttempts = 0;
        }

        return code;
    }

    public bool TryConsume(string? suppliedCode)
    {
        lock (_sync)
        {
            if (_salt is null || _hash is null) return false;

            if (_timeProvider.GetUtcNow() >= _expiresAt || _failedAttempts >= MaximumAttempts)
            {
                ClearUnsafe();
                return false;
            }

            if (suppliedCode is null || suppliedCode.Length != 8 || suppliedCode.Any(character => character is < '0' or > '9'))
            {
                _failedAttempts++;
                if (_failedAttempts >= MaximumAttempts) ClearUnsafe();
                return false;
            }

            var candidate = Hash(suppliedCode, _salt);
            var valid = CryptographicOperations.FixedTimeEquals(candidate, _hash);
            CryptographicOperations.ZeroMemory(candidate);

            if (!valid)
            {
                _failedAttempts++;
                if (_failedAttempts >= MaximumAttempts) ClearUnsafe();
                return false;
            }

            ClearUnsafe();
            return true;
        }
    }

    public void Revoke()
    {
        lock (_sync) ClearUnsafe();
    }

    private static byte[] Hash(string code, byte[] salt)
    {
        var codeBytes = Encoding.UTF8.GetBytes(code);
        var input = new byte[salt.Length + codeBytes.Length];
        Buffer.BlockCopy(salt, 0, input, 0, salt.Length);
        Buffer.BlockCopy(codeBytes, 0, input, salt.Length, codeBytes.Length);
        var result = SHA256.HashData(input);
        CryptographicOperations.ZeroMemory(codeBytes);
        CryptographicOperations.ZeroMemory(input);
        return result;
    }

    private void ClearUnsafe()
    {
        if (_salt is not null) CryptographicOperations.ZeroMemory(_salt);
        if (_hash is not null) CryptographicOperations.ZeroMemory(_hash);
        _salt = null;
        _hash = null;
        _expiresAt = DateTimeOffset.MinValue;
        _failedAttempts = 0;
    }
}
