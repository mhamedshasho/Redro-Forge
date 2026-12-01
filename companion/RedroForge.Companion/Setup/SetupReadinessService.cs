namespace RedroForge.Companion.Setup;

public sealed record ReadinessCheck(string Name, bool Passed, string Details);

public sealed class SetupReadinessService
{
    public IReadOnlyList<ReadinessCheck> Run()
    {
        var checks = new List<ReadinessCheck>();

        checks.Add(new ReadinessCheck(
            "نظام التشغيل",
            OperatingSystem.IsWindows(),
            OperatingSystem.IsWindows() ? $"Windows · الإصدار {Environment.OSVersion.Version}" : "يتطلب Windows"));

        checks.Add(new ReadinessCheck(
            "معمارية النظام",
            Environment.Is64BitOperatingSystem,
            Environment.Is64BitOperatingSystem ? "Windows 64-bit" : "يتطلب Windows 64-bit"));

        var dataDirectory = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Redro",
            "Forge");

        try
        {
            Directory.CreateDirectory(dataDirectory);
            var probe = Path.Combine(dataDirectory, $".write-check-{Guid.NewGuid():N}.tmp");
            File.WriteAllText(probe, "ok");
            File.Delete(probe);
            checks.Add(new ReadinessCheck("التخزين المحلي", true, "يمكن إنشاء الملفات وحذفها ضمن مجلد بيانات التطبيق"));
        }
        catch (Exception ex)
        {
            checks.Add(new ReadinessCheck("التخزين المحلي", false, $"تعذرت الكتابة في مجلد بيانات التطبيق: {ex.Message}"));
        }

        var configuredUrl = Environment.GetEnvironmentVariable("FORGE_CONTROL_URL");
        if (string.IsNullOrWhiteSpace(configuredUrl))
        {
            checks.Add(new ReadinessCheck("خدمة الاتصال", false, "لم يتم إعداد عنوان الخدمة بعد؛ لم يتم إنشاء اتصال أو إرسال بيانات"));
        }
        else if (Uri.TryCreate(configuredUrl, UriKind.Absolute, out var uri)
            && uri.Scheme == Uri.UriSchemeHttps
            && string.IsNullOrEmpty(uri.UserInfo))
        {
            checks.Add(new ReadinessCheck("خدمة الاتصال", true, $"العنوان مضبوط بصيغة HTTPS: {uri.Host} · لم يتم اختبار الاتصال"));
        }
        else
        {
            checks.Add(new ReadinessCheck("خدمة الاتصال", false, "العنوان غير صالح؛ يجب أن يكون HTTPS دون بيانات اعتماد مضمنة"));
        }

        return checks;
    }
}
