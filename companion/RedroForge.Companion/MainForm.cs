using System.Diagnostics;
using System.Text.Json;
using RedroForge.Companion.Security;
using RedroForge.Companion.Storage;
using RedroForge.Companion.Setup;

namespace RedroForge.Companion;

public sealed class MainForm : Form
{
    private readonly Label _status;
    private readonly Label _details;
    private readonly Button _stopButton;
    private readonly SessionAuthorizationService _authorization = new();
    private readonly LocalWorkspaceStore _workspaceStore = new();
    private readonly Label _storageStatus;
    private readonly Label _readinessStatus;
    private readonly SetupReadinessService _readiness = new();

    public MainForm()
    {
        Text = "REDRO FORGE · Companion";
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(520, 440);
        Size = new Size(660, 710);
        BackColor = Color.FromArgb(17, 17, 20);
        ForeColor = Color.FromArgb(245, 245, 247);
        Font = new Font("Segoe UI", 10F);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;

        var header = new Label
        {
            Text = "REDRO FORGE",
            Font = new Font("Segoe UI", 19F, FontStyle.Bold),
            ForeColor = Color.FromArgb(239, 55, 66),
            AutoSize = true,
            Location = new Point(28, 24)
        };

        var subtitle = new Label
        {
            Text = "Windows Companion",
            ForeColor = Color.FromArgb(175, 175, 184),
            AutoSize = true,
            Location = new Point(30, 62)
        };

        var panel = new Panel
        {
            Location = new Point(28, 112),
            Size = new Size(548, 174),
            BackColor = Color.FromArgb(29, 29, 34)
        };

        _status = new Label
        {
            Text = "غير متصل",
            Font = new Font("Segoe UI", 14F, FontStyle.Bold),
            ForeColor = Color.FromArgb(255, 190, 95),
            AutoSize = true,
            Location = new Point(20, 20)
        };

        _details = new Label
        {
            Text = "هذه نسخة تأسيسية فقط. الاتصال بالهاتف والأوامر عن بُعد غير مفعّلة.",
            ForeColor = Color.FromArgb(210, 210, 216),
            Location = new Point(20, 60),
            Size = new Size(500, 58)
        };

        var safety = new Label
        {
            Text = "لا يعمل التطبيق في الخلفية، ولا يستقبل أوامر، ولا يلتقط الشاشة أو يسجل ضغطات المفاتيح.",
            ForeColor = Color.FromArgb(160, 160, 170),
            Location = new Point(20, 124),
            Size = new Size(500, 38)
        };

        panel.Controls.AddRange([_status, _details, safety]);

        _storageStatus = new Label
        {
            Text = "التخزين المحلي: جارٍ الفحص...",
            ForeColor = Color.FromArgb(190, 190, 200),
            Location = new Point(30, 300),
            Size = new Size(530, 24)
        };

        var openStorageButton = new Button
        {
            Text = "فتح مجلد بيانات Redro Forge",
            Location = new Point(28, 520),
            Size = new Size(270, 38),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(48, 48, 56),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        openStorageButton.FlatAppearance.BorderColor = Color.FromArgb(75, 75, 85);
        openStorageButton.Click += (_, _) =>
        {
            try
            {
                Directory.CreateDirectory(_workspaceStore.DataDirectory);
                Process.Start(new ProcessStartInfo
                {
                    FileName = "explorer.exe",
                    Arguments = _workspaceStore.DataDirectory,
                    UseShellExecute = true
                });
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, ex.Message, "تعذّر فتح مجلد البيانات", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        };


        var exportBackupButton = new Button
        {
            Text = "تصدير نسخة احتياطية",
            Location = new Point(28, 334),
            Size = new Size(270, 38),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(48, 48, 56),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        exportBackupButton.FlatAppearance.BorderColor = Color.FromArgb(75, 75, 85);
        exportBackupButton.Click += async (_, _) =>
        {
            using var dialog = new SaveFileDialog
            {
                Title = "حفظ نسخة Redro Forge الاحتياطية",
                Filter = "Redro Forge backup (*.json)|*.json",
                FileName = "redro-forge-workspace-backup.json",
                AddExtension = true,
                DefaultExt = "json"
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            try
            {
                await _workspaceStore.ExportToFileAsync(dialog.FileName);
                MessageBox.Show(this, "تم تصدير بيانات Companion المحلية. هذه النسخة لا تتضمن بيانات المتصفح أو سجل PWA بعد.", "اكتمل التصدير", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, ex.Message, "تعذّر تصدير النسخة", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        };

        var restoreBackupButton = new Button
        {
            Text = "استعادة نسخة احتياطية",
            Location = new Point(310, 334),
            Size = new Size(266, 38),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(68, 43, 48),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        restoreBackupButton.FlatAppearance.BorderColor = Color.FromArgb(115, 65, 73);
        restoreBackupButton.Click += async (_, _) =>
        {
            using var dialog = new OpenFileDialog
            {
                Title = "اختر نسخة Redro Forge الاحتياطية",
                Filter = "Redro Forge backup (*.json)|*.json|JSON files (*.json)|*.json",
                CheckFileExists = true,
                Multiselect = false
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            var confirm = MessageBox.Show(this, "سيتم استبدال مساحة Companion الحالية بالنسخة المختارة. سيُنشأ حفظ أمان للبيانات الحالية قبل الاستعادة. هل تريد المتابعة؟", "تأكيد الاستعادة", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
            if (confirm != DialogResult.Yes) return;
            try
            {
                await _workspaceStore.RestoreFromFileAsync(dialog.FileName);
                await RefreshStorageStatusAsync();
                MessageBox.Show(this, "تمت استعادة مساحة Companion المحلية بنجاح.", "اكتملت الاستعادة", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, ex.Message, "تعذّرت الاستعادة", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        };

        var readinessButton = new Button
        {
            Text = "فحص جاهزية الإعداد",
            Location = new Point(28, 390),
            Size = new Size(270, 38),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(145, 35, 43),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        readinessButton.FlatAppearance.BorderSize = 0;
        readinessButton.Click += (_, _) =>
        {
            var checks = _readiness.Run();
            var passed = checks.Count(check => check.Passed);
            _readinessStatus.Text = string.Join(Environment.NewLine, checks.Select(check =>
                $"{(check.Passed ? "✓" : "•")} {check.Name}: {check.Details}"));
            _readinessStatus.ForeColor = passed == checks.Count
                ? Color.FromArgb(120, 205, 145)
                : Color.FromArgb(235, 190, 130);
            _details.Text = $"فحص الجاهزية: {passed} من {checks.Count} بنجاح. هذا الفحص محلي ولا ينشئ اتصالاً بالهاتف.";
        };

        _readinessStatus = new Label
        {
            Text = "لم يتم فحص متطلبات الإعداد بعد.",
            ForeColor = Color.FromArgb(190, 190, 200),
            Location = new Point(30, 438),
            Size = new Size(550, 70)
        };

        _stopButton = new Button
        {
            Text = "إيقاف الجلسات وإغلاق Companion",
            Location = new Point(28, 570),
            Size = new Size(270, 42),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(145, 35, 43),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        _stopButton.FlatAppearance.BorderSize = 0;
        _stopButton.Click += (_, _) =>
        {
            _authorization.RevokeAll();
            Close();
        };
        FormClosing += (_, _) => _authorization.RevokeAll();

        var footer = new Label
        {
            Text = "Foundation build · لا توجد جلسات تحكم نشطة",
            ForeColor = Color.FromArgb(130, 130, 140),
            AutoSize = true,
            Location = new Point(28, 630)
        };

        Controls.AddRange([header, subtitle, panel, _storageStatus, exportBackupButton, restoreBackupButton, readinessButton, _readinessStatus, openStorageButton, _stopButton, footer]);
        Shown += async (_, _) => await RefreshStorageStatusAsync();
    }

    private async Task RefreshStorageStatusAsync()
    {
        try
        {
            var data = await _workspaceStore.LoadAsync<JsonElement?>();
            var backups = _workspaceStore.ListBackups().Count;
            _storageStatus.Text = data.HasValue
                ? $"التخزين المحلي: جاهز · توجد بيانات محفوظة · النسخ الاحتياطية: {backups}"
                : $"التخزين المحلي: جاهز · لم تُحفظ بيانات بعد · النسخ الاحتياطية: {backups}";
            _storageStatus.ForeColor = Color.FromArgb(120, 205, 145);
        }
        catch (Exception ex)
        {
            _storageStatus.Text = "التخزين المحلي: تعذّر قراءة البيانات";
            _storageStatus.ForeColor = Color.FromArgb(255, 135, 120);
            _details.Text = "تعذّر فحص مساحة العمل المحلية: " + ex.Message;
        }
    }
}
