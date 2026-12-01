using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace RedroForge.Companion.Security;

public sealed class SecureCredentialStore
{
    private readonly string _directory;
    private readonly string _credentialPath;
    private readonly SemaphoreSlim _gate = new(1, 1);

    public SecureCredentialStore()
    {
        _directory = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Redro", "Forge", "Security");
        _credentialPath = Path.Combine(_directory, "device-credential.bin");
    }

    public async Task SaveAsync(DeviceCredential credential, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(credential);
        if (string.IsNullOrWhiteSpace(credential.DeviceId) || credential.DeviceId.Length > 128)
            throw new ArgumentException("Invalid device identifier.", nameof(credential));
        if (string.IsNullOrWhiteSpace(credential.AccessToken) || credential.AccessToken.Length > 4096)
            throw new ArgumentException("Invalid access token.", nameof(credential));
        if (credential.ExpiresAtUtc <= DateTimeOffset.UtcNow)
            throw new ArgumentException("Credential is already expired.", nameof(credential));

        await _gate.WaitAsync(cancellationToken);
        try
        {
            Directory.CreateDirectory(_directory);
            var json = JsonSerializer.SerializeToUtf8Bytes(credential);
            var protectedBytes = ProtectedData.Protect(json, null, DataProtectionScope.CurrentUser);
            CryptographicOperations.ZeroMemory(json);
            var temporary = _credentialPath + ".tmp";
            await File.WriteAllBytesAsync(temporary, protectedBytes, cancellationToken);
            CryptographicOperations.ZeroMemory(protectedBytes);
            File.Move(temporary, _credentialPath, true);
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task<DeviceCredential?> LoadAsync(CancellationToken cancellationToken = default)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (!File.Exists(_credentialPath)) return null;
            var protectedBytes = await File.ReadAllBytesAsync(_credentialPath, cancellationToken);
            byte[]? clearBytes = null;
            try
            {
                clearBytes = ProtectedData.Unprotect(protectedBytes, null, DataProtectionScope.CurrentUser);
                var credential = JsonSerializer.Deserialize<DeviceCredential>(clearBytes);
                if (credential is null || credential.ExpiresAtUtc <= DateTimeOffset.UtcNow)
                {
                    DeleteUnsafe();
                    return null;
                }
                return credential;
            }
            catch (CryptographicException)
            {
                DeleteUnsafe();
                return null;
            }
            finally
            {
                CryptographicOperations.ZeroMemory(protectedBytes);
                if (clearBytes is not null) CryptographicOperations.ZeroMemory(clearBytes);
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task DeleteAsync(CancellationToken cancellationToken = default)
    {
        await _gate.WaitAsync(cancellationToken);
        try { DeleteUnsafe(); }
        finally { _gate.Release(); }
    }

    private void DeleteUnsafe()
    {
        if (!File.Exists(_credentialPath)) return;
        try
        {
            var bytes = File.ReadAllBytes(_credentialPath);
            CryptographicOperations.ZeroMemory(bytes);
        }
        catch { }
        File.Delete(_credentialPath);
    }
}

public sealed class DeviceCredential
{
    public string DeviceId { get; set; } = "";
    public string AccessToken { get; set; } = "";
    public DateTimeOffset ExpiresAtUtc { get; set; }
}
