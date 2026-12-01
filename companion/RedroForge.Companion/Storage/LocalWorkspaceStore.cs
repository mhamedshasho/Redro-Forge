using System.Text.Json;
using System.Text.Json.Serialization;

namespace RedroForge.Companion.Storage;

public sealed class LocalWorkspaceStore
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = false,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private readonly string _root;
    private readonly string _dataPath;
    private readonly string _backupDirectory;
    private readonly SemaphoreSlim _gate = new(1, 1);

    public LocalWorkspaceStore()
    {
        _root = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Redro",
            "Forge");

        _dataPath = Path.Combine(_root, "workspace.json");
        _backupDirectory = Path.Combine(_root, "Backups");
    }

    public string DataDirectory => _root;

    public async Task<T?> LoadAsync<T>(CancellationToken cancellationToken = default)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (!File.Exists(_dataPath)) return default;
            await using var stream = new FileStream(_dataPath, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, true);
            var envelope = await JsonSerializer.DeserializeAsync<StoreEnvelope<T>>(stream, JsonOptions, cancellationToken);
            if (envelope is null || envelope.Format != "redro-forge-local" || envelope.Version != 1)
                throw new InvalidDataException("Unsupported or invalid Redro Forge local data file.");
            return envelope.Data;
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task SaveAsync<T>(T data, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(data);
        await _gate.WaitAsync(cancellationToken);
        try
        {
            Directory.CreateDirectory(_root);
            Directory.CreateDirectory(_backupDirectory);

            if (File.Exists(_dataPath))
            {
                var backupName = "workspace-" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff") + ".json";
                File.Copy(_dataPath, Path.Combine(_backupDirectory, backupName), false);
                PruneBackups(20);
            }

            var envelope = new StoreEnvelope<T>
            {
                Format = "redro-forge-local",
                Version = 1,
                SavedAtUtc = DateTime.UtcNow,
                Data = data
            };

            var temporaryPath = _dataPath + ".tmp";
            await using (var stream = new FileStream(temporaryPath, FileMode.Create, FileAccess.Write, FileShare.None, 65536, true))
            {
                await JsonSerializer.SerializeAsync(stream, envelope, JsonOptions, cancellationToken);
                await stream.FlushAsync(cancellationToken);
            }

            File.Move(temporaryPath, _dataPath, true);
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task RestoreBackupAsync(string backupFileName, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(backupFileName) ||
            !string.Equals(Path.GetFileName(backupFileName), backupFileName, StringComparison.Ordinal))
            throw new ArgumentException("Invalid backup file name.", nameof(backupFileName));

        var source = Path.Combine(_backupDirectory, backupFileName);
        if (!File.Exists(source)) throw new FileNotFoundException("Backup not found.", source);

        await _gate.WaitAsync(cancellationToken);
        try
        {
            Directory.CreateDirectory(_root);
            var temporaryPath = _dataPath + ".restore.tmp";
            try
            {
                await using (var input = new FileStream(source, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, true))
                {
                    var envelope = await JsonSerializer.DeserializeAsync<JsonDocument>(input, JsonOptions, cancellationToken);
                    if (envelope is null ||
                        !envelope.RootElement.TryGetProperty("format", out var format) ||
                        format.ValueKind != JsonValueKind.String ||
                        format.GetString() != "redro-forge-local" ||
                        !envelope.RootElement.TryGetProperty("version", out var version) ||
                        !version.TryGetInt32(out var versionNumber) ||
                        versionNumber != 1 ||
                        !envelope.RootElement.TryGetProperty("data", out var data) ||
                        data.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
                        throw new InvalidDataException("Invalid Redro Forge backup.");
                }

                if (File.Exists(_dataPath))
                {
                    Directory.CreateDirectory(_backupDirectory);
                    var safetyCopy = "workspace-before-restore-" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff") + ".json";
                    File.Copy(_dataPath, Path.Combine(_backupDirectory, safetyCopy), false);
                    PruneBackups(20);
                }

                File.Copy(source, temporaryPath, true);
                File.Move(temporaryPath, _dataPath, true);
            }
            finally
            {
                if (File.Exists(temporaryPath)) File.Delete(temporaryPath);
            }
        }
        finally
        {
            _gate.Release();
        }
    }


    public async Task ExportToFileAsync(string destinationPath, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(destinationPath)) throw new ArgumentException("A destination path is required.", nameof(destinationPath));
        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (!File.Exists(_dataPath)) throw new FileNotFoundException("No local workspace has been saved yet.", _dataPath);
            var fullPath = Path.GetFullPath(destinationPath);
            var directory = Path.GetDirectoryName(fullPath);
            if (!string.IsNullOrWhiteSpace(directory)) Directory.CreateDirectory(directory);
            File.Copy(_dataPath, fullPath, true);
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task RestoreFromFileAsync(string sourcePath, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(sourcePath)) throw new ArgumentException("A source path is required.", nameof(sourcePath));
        var fullSourcePath = Path.GetFullPath(sourcePath);
        if (!File.Exists(fullSourcePath)) throw new FileNotFoundException("Backup file not found.", fullSourcePath);
        await _gate.WaitAsync(cancellationToken);
        try
        {
            await ValidateBackupAsync(fullSourcePath, cancellationToken);
            Directory.CreateDirectory(_root);
            Directory.CreateDirectory(_backupDirectory);
            if (File.Exists(_dataPath))
            {
                var safetyCopy = "workspace-before-restore-" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff") + ".json";
                File.Copy(_dataPath, Path.Combine(_backupDirectory, safetyCopy), false);
                PruneBackups(20);
            }
            var temporaryPath = _dataPath + ".external-restore.tmp";
            try
            {
                File.Copy(fullSourcePath, temporaryPath, true);
                File.Move(temporaryPath, _dataPath, true);
            }
            finally
            {
                if (File.Exists(temporaryPath)) File.Delete(temporaryPath);
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    private static async Task ValidateBackupAsync(string path, CancellationToken cancellationToken)
    {
        await using var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, true);
        using var envelope = await JsonDocument.ParseAsync(input, cancellationToken: cancellationToken);
        var root = envelope.RootElement;
        if (root.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("format", out var format) ||
            format.ValueKind != JsonValueKind.String ||
            format.GetString() != "redro-forge-local" ||
            !root.TryGetProperty("version", out var version) ||
            !version.TryGetInt32(out var versionNumber) ||
            versionNumber != 1 ||
            !root.TryGetProperty("data", out var data) ||
            data.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            throw new InvalidDataException("Invalid Redro Forge backup.");
    }

    public IReadOnlyList<string> ListBackups()
    {
        if (!Directory.Exists(_backupDirectory)) return [];
        return Directory.GetFiles(_backupDirectory, "workspace-*.json")
            .OrderByDescending(File.GetLastWriteTimeUtc)
            .Select(Path.GetFileName)
            .Where(name => !string.IsNullOrWhiteSpace(name))
            .Cast<string>()
            .ToArray();
    }

    private void PruneBackups(int keep)
    {
        var files = Directory.GetFiles(_backupDirectory, "workspace-*.json")
            .OrderByDescending(File.GetLastWriteTimeUtc)
            .Skip(keep);
        foreach (var file in files)
        {
            try { File.Delete(file); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    private sealed class StoreEnvelope<T>
    {
        public string Format { get; set; } = "";
        public int Version { get; set; }
        public DateTime SavedAtUtc { get; set; }
        public T? Data { get; set; }
    }
}
