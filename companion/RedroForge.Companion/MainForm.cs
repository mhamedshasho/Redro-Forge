using System.Diagnostics;
using System.Text.Json;
using QRCoder;
using RedroForge.Companion.Security;
using RedroForge.Companion.Storage;
using RedroForge.Companion.Setup;
using RedroForge.Companion.Networking;

namespace RedroForge.Companion;

public sealed class MainForm : Form
{
    private readonly Label _status;
    private readonly Label _details;
    private readonly Button _stopButton;
    private readonly SessionAuthorizationService _authorization = new();
    private readonly SafeCommandExecutor _commandExecutor;
    private readonly LocalWorkspaceStore _workspaceStore = new();
    private readonly Label _storageStatus;
    private readonly Label _readinessStatus;
    private readonly SetupReadinessService _readiness = new();
    private readonly SecureCredentialStore _credentialStore = new();
    private readonly CancellationTokenSource _formCancellation = new();
    private readonly TextBox _serverUrl;
    private readonly Button _pairButton;
    private readonly Label _pairingCode;
    private readonly Label _pairingStatus;
    private readonly ComboBox _lanAddress;
    private readonly Button _localStartButton;
    private readonly Label _localStatus;
    private LocalHealthHost? _localHost;
    private LocalTlsHost? _tlsHost;
    private readonly Button _tlsStartButton;
    private readonly Label _tlsStatus;
    private readonly Button _qrButton;
    private readonly Label _controlStatus;
    private OutboundControlChannel? _controlChannel;

    public MainForm()
    {
        _commandExecutor = new SafeCommandExecutor(_authorization);
        Text = "REDRO FORGE · Companion";
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(520, 440);
        Size = new Size(660, 980);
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
            Text = "اربط هذا الكمبيوتر بهاتفك عبر خادم Forge آمن. التحكم المباشر لا يزال قيد التطوير.",
            ForeColor = Color.FromArgb(210, 210, 216),
            Location = new Point(20, 60),
            Size = new Size(500, 58)
        };

        var safety = new Label
        {
            Text = "يعمل الاقتران عبر HTTPS فقط، ولا يبدأ مشاهدة الشاشة أو التحكم بها تلقائياً.",
            ForeColor = Color.FromArgb(160, 160, 170),
            Location = new Point(20, 124),
            Size = new Size(500, 38)
        };

        panel.Controls.AddRange([_status, _details, safety]);

        _storageStatus = new Label
        {
            Text = "التخزين المحلي: جارٍ الفحص...",
            ForeColor = Color.FromArgb(190, 190, 200),
            Location = new Point(30, 620),
            Size = new Size(530, 24)
        };

        _controlStatus = new Label
        {
            Text = "قناة التحكم: لم تتم التهيئة بعد",
            ForeColor = Color.FromArgb(190, 190, 200),
            Location = new Point(30, 650),
            Size = new Size(530, 38)
        };

        var openStorageButton = new Button
        {
            Text = "فتح مجلد بيانات Redro Forge",
            Location = new Point(28, 840),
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
            Location = new Point(28, 650),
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
            Location = new Point(310, 650),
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
            Location = new Point(28, 705),
            Size = new Size(270, 38),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(145, 35, 43),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        readinessButton.FlatAppearance.BorderSize = 0;
        _readinessStatus = new Label
        {
            Text = "لم يتم فحص متطلبات الإعداد بعد.",
            ForeColor = Color.FromArgb(190, 190, 200),
            Location = new Point(30, 753),
            Size = new Size(550, 70)
        };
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

        _stopButton = new Button
        {
            Text = "إيقاف الجلسات وإغلاق Companion",
            Location = new Point(28, 890),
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
        FormClosing += async (_, _) =>
        {
            _formCancellation.Cancel();
            _authorization.RevokeAll();
            if (_localHost is not null)
            {
                await _localHost.DisposeAsync();
                _localHost = null;
            }
            if (_tlsHost is not null)
            {
                await _tlsHost.DisposeAsync();
                _tlsHost = null;
            }
            if (_controlChannel is not null)
            {
                await _controlChannel.DisposeAsync();
                _controlChannel = null;
            }
        };

        var footer = new Label
        {
            Text = "Foundation build · لا توجد جلسات تحكم نشطة",
            ForeColor = Color.FromArgb(130, 130, 140),
            AutoSize = true,
            Location = new Point(28, 940)
        };

        var serverLabel = new Label
        {
            Text = "عنوان خادم Forge (HTTPS)",
            ForeColor = Color.FromArgb(205, 205, 214),
            Location = new Point(30, 300),
            Size = new Size(220, 22)
        };

        _serverUrl = new TextBox
        {
            Text = "https://",
            Location = new Point(28, 326),
            Size = new Size(365, 34),
            BackColor = Color.FromArgb(34, 34, 40),
            ForeColor = Color.White,
            BorderStyle = BorderStyle.FixedSingle
        };

        _pairButton = new Button
        {
            Text = "إنشاء رمز ربط",
            Location = new Point(405, 324),
            Size = new Size(171, 38),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(145, 35, 43),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        _pairButton.FlatAppearance.BorderSize = 0;
        _pairButton.Click += async (_, _) => await PairWithPhoneAsync();

        _pairingCode = new Label
        {
            Text = "رمز الربط سيظهر هنا",
            Font = new Font("Segoe UI", 19F, FontStyle.Bold),
            ForeColor = Color.FromArgb(245, 245, 247),
            Location = new Point(30, 370),
            Size = new Size(250, 38)
        };

        _pairingStatus = new Label
        {
            Text = "الاقتران السحابي الحالي منفصل عن وضع Local First.",
            ForeColor = Color.FromArgb(190, 190, 200),
            Location = new Point(30, 412),
            Size = new Size(550, 40)
        };

        var localTitle = new Label
        {
            Text = "اتصال محلي · نفس شبكة Wi-Fi",
            Font = new Font("Segoe UI", 11F, FontStyle.Bold),
            ForeColor = Color.FromArgb(239, 55, 66),
            Location = new Point(30, 458),
            Size = new Size(300, 26)
        };

        _lanAddress = new ComboBox
        {
            DropDownStyle = ComboBoxStyle.DropDownList,
            Location = new Point(28, 488),
            Size = new Size(260, 32),
            BackColor = Color.FromArgb(34, 34, 40),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat
        };

        var refreshLanButton = new Button
        {
            Text = "تحديث الشبكات",
            Location = new Point(298, 486),
            Size = new Size(125, 36),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(48, 48, 56),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        refreshLanButton.Click += (_, _) => RefreshLanAddresses();

        _localStartButton = new Button
        {
            Text = "تشغيل الفحص المحلي",
            Location = new Point(432, 486),
            Size = new Size(144, 36),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(145, 35, 43),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        _localStartButton.FlatAppearance.BorderSize = 0;
        _localStartButton.Click += async (_, _) => await ToggleLocalHostAsync();

        _localStatus = new Label
        {
            Text = "متوقف · لا يوجد اتصال محلي نشط",
            ForeColor = Color.FromArgb(190, 190, 200),
            Location = new Point(30, 530),
            Size = new Size(390, 58)
        };

        _tlsStartButton = new Button
        {
            Text = "تشغيل HTTPS الآمن",
            Location = new Point(432, 530),
            Size = new Size(144, 36),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(145, 35, 43),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        _tlsStartButton.FlatAppearance.BorderSize = 0;
        _tlsStartButton.Click += async (_, _) => await ToggleTlsHostAsync();

        _tlsStatus = new Label
        {
            Text = "HTTPS متوقف · لا يوجد خادم TLS نشط",
            ForeColor = Color.FromArgb(190, 190, 200),
            Location = new Point(30, 570),
            Size = new Size(255, 48)
        };

        _qrButton = new Button
        {
            Text = "عرض QR للهاتف",
            Location = new Point(298, 570),
            Size = new Size(125, 36),
            FlatStyle = FlatStyle.Flat,
            BackColor = Color.FromArgb(48, 48, 56),
            ForeColor = Color.White,
            Cursor = Cursors.Hand
        };
        _qrButton.FlatAppearance.BorderColor = Color.FromArgb(75, 75, 85);
        _qrButton.Click += (_, _) => ShowPairingQr();

        Controls.AddRange([header, subtitle, panel, _storageStatus, _controlStatus, exportBackupButton, restoreBackupButton, readinessButton, _readinessStatus, openStorageButton, _stopButton, footer, serverLabel, _serverUrl, _pairButton, _pairingCode, _pairingStatus, localTitle, _lanAddress, refreshLanButton, _localStartButton, _localStatus, _tlsStartButton, _tlsStatus, _qrButton]);
        Shown += async (_, _) =>
        {
            RefreshLanAddresses();
            await RefreshStorageStatusAsync();
            await InitializeControlChannelAsync();
        };
    }

    private void RefreshLanAddresses()
    {
        _lanAddress.Items.Clear();
        foreach (var address in LocalHealthHost.GetPrivateLanAddresses())
            _lanAddress.Items.Add(address.ToString());
        if (_lanAddress.Items.Count > 0) _lanAddress.SelectedIndex = 0;
        _localStatus.Text = _lanAddress.Items.Count > 0
            ? "تم العثور على عناوين شبكة محلية خاصة. اختر الشبكة التي يتصل بها هاتفك."
            : "لم يتم العثور على عنوان IPv4 خاص نشط. تحقق من اتصال Wi-Fi أو Ethernet.";
    }

    private async Task ToggleLocalHostAsync()
    {
        if (_localHost is not null)
        {
            await _localHost.DisposeAsync();
            _localHost = null;
            _localStartButton.Text = "تشغيل الفحص المحلي";
            _localStatus.Text = "متوقف · تم إغلاق منفذ الفحص المحلي.";
            return;
        }

        if (_lanAddress.SelectedItem is not string selected ||
            !System.Net.IPAddress.TryParse(selected, out var address))
        {
            MessageBox.Show(this, "اختر عنوان شبكة محلية صالحاً أولاً.", "لا توجد شبكة محددة", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        _localStartButton.Enabled = false;
        try
        {
            _localHost = await LocalHealthHost.StartAsync(address, _formCancellation.Token);
            _localStartButton.Text = "إيقاف الفحص المحلي";
            _localStatus.Text = $"الفحص المحلي يعمل على: {_localHost.HealthUri}\nهذا endpoint تشخيصي فقط؛ لا ينفذ اقتراناً أو مشاهدة شاشة أو تحكماً ولا يستقبل رموز دخول.";
        }
        catch (Exception ex)
        {
            _localStatus.Text = "تعذّر تشغيل الفحص المحلي: " + ex.Message;
            if (_localHost is not null)
            {
                await _localHost.DisposeAsync();
                _localHost = null;
            }
        }
        finally
        {
            _localStartButton.Enabled = true;
        }
    }

    private async Task ToggleTlsHostAsync()
    {
        if (_tlsHost is not null)
        {
            await _tlsHost.DisposeAsync();
            _tlsHost = null;
            _tlsStartButton.Text = "تشغيل HTTPS الآمن";
            _tlsStatus.Text = "HTTPS متوقف · تم إغلاق مستمع TLS وحذف الشهادة المؤقتة من الذاكرة.";
            return;
        }

        if (_lanAddress.SelectedItem is not string selected ||
            !System.Net.IPAddress.TryParse(selected, out var address))
        {
            MessageBox.Show(this, "اختر عنوان شبكة محلية صالحاً أولاً.", "لا توجد شبكة محددة", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        _tlsStartButton.Enabled = false;
        try
        {
            _tlsHost = await LocalTlsHost.StartAsync(address, _formCancellation.Token);
            _tlsStartButton.Text = "إيقاف HTTPS";
            _tlsStatus.Text = $"HTTPS يعمل: {_tlsHost.HttpsUri}\nSHA-256: {_tlsHost.FingerprintSha256}\nالاقتران المحلي جاهز؛ اعرض QR ثم امسحه من Android.";
            _tlsStatus.ForeColor = Color.FromArgb(120, 205, 145);
        }
        catch (Exception ex)
        {
            _tlsStatus.Text = "تعذّر تشغيل HTTPS: " + ex.Message;
            _tlsStatus.ForeColor = Color.FromArgb(255, 135, 120);
            if (_tlsHost is not null)
            {
                await _tlsHost.DisposeAsync();
                _tlsHost = null;
            }
        }
        finally
        {
            if (!IsDisposed) _tlsStartButton.Enabled = true;
        }
    }

    private async Task PairWithPhoneAsync()
    {
        if (!Uri.TryCreate(_serverUrl.Text.Trim(), UriKind.Absolute, out var serverUri) || serverUri.Scheme != Uri.UriSchemeHttps)
        {
            MessageBox.Show(this, "أدخل عنوان خادم صالحاً يبدأ بـ https://", "عنوان الخادم غير صالح", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        _pairButton.Enabled = false;
        _pairingCode.Text = "••••••••";
        _pairingStatus.Text = "جارٍ إنشاء طلب الاقتران الآمن...";
        try
        {
            using var client = new DevicePairingClient(serverUri);
            using var pairingCancellation = CancellationTokenSource.CreateLinkedTokenSource(_formCancellation.Token);
            var started = await client.StartAsync(Environment.MachineName, pairingCancellation.Token);
            _pairingCode.Text = started.Code;
            _pairingStatus.Text = "أدخل الرمز في تطبيق الهاتف. الرمز صالح لثلاث دقائق.";

            var expiresAt = DateTimeOffset.UtcNow.AddSeconds(Math.Clamp(started.ExpiresInSeconds, 1, 180));
            while (DateTimeOffset.UtcNow < expiresAt && !pairingCancellation.IsCancellationRequested)
            {
                var result = await client.GetStatusAsync(started.PairingId, started.PollSecret, pairingCancellation.Token);
                if (result.Status == "paired" && !string.IsNullOrWhiteSpace(result.DeviceId) && !string.IsNullOrWhiteSpace(result.DeviceToken))
                {
                    await _credentialStore.SaveAsync(new DeviceCredential
                    {
                        DeviceId = result.DeviceId,
                        AccessToken = result.DeviceToken,
                        ExpiresAtUtc = DateTimeOffset.UtcNow.AddDays(30)
                    }, pairingCancellation.Token);
                    _pairingCode.Text = "تم الربط";
                    _pairingStatus.Text = "تم حفظ اعتماد هذا الكمبيوتر محلياً بشكل محمي. قناة التحكم لم تُفعّل بعد.";
                    _status.Text = "تم اقتران الكمبيوتر";
                    _status.ForeColor = Color.FromArgb(120, 205, 145);
                    return;
                }
                await Task.Delay(TimeSpan.FromSeconds(2), pairingCancellation.Token);
            }

            _pairingStatus.Text = "انتهت صلاحية رمز الربط. أنشئ رمزاً جديداً وحاول مرة أخرى.";
            _pairingCode.Text = "منتهي";
        }
        catch (OperationCanceledException) when (_formCancellation.IsCancellationRequested)
        {
        }
        catch (Exception ex)
        {
            _pairingStatus.Text = "تعذّر إكمال الاقتران: " + ex.Message;
            _pairingCode.Text = "غير متصل";
        }
        finally
        {
            if (!IsDisposed) _pairButton.Enabled = true;
        }
    }

    private void ShowPairingQr()
    {
        if (_tlsHost is null)
        {
            MessageBox.Show(this, "شغّل HTTPS الآمن أولاً لإنشاء QR جديد.", "HTTPS غير نشط", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(_tlsHost.PairingQrPayload, QRCodeGenerator.ECCLevel.Q);
        var bytes = new PngByteQRCode(data).GetGraphic(8);
        using var stream = new MemoryStream(bytes);
        using var source = Image.FromStream(stream);
        var image = new Bitmap(source);
        using var dialog = new Form
        {
            Text = "REDRO FORGE · QR الاقتران المحلي",
            StartPosition = FormStartPosition.CenterParent,
            ClientSize = new Size(430, 520),
            BackColor = Color.FromArgb(17, 17, 20),
            ForeColor = Color.White,
            FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false,
            MinimizeBox = false
        };
        var picture = new PictureBox
        {
            Image = image,
            SizeMode = PictureBoxSizeMode.Zoom,
            Location = new Point(35, 25),
            Size = new Size(360, 360),
            BackColor = Color.White
        };
        var hint = new Label
        {
            Text = "افتح Redro Forge على Android وامسح الرمز.\nيبقى الرمز صالحاً خمس دقائق فقط.",
            TextAlign = ContentAlignment.MiddleCenter,
            Location = new Point(20, 405),
            Size = new Size(390, 54),
            ForeColor = Color.FromArgb(210, 210, 216)
        };
        dialog.Controls.Add(picture);
        dialog.Controls.Add(hint);
        dialog.ShowDialog(this);
        image.Dispose();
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

    private async Task InitializeControlChannelAsync()
    {
        var configuredUrl = Environment.GetEnvironmentVariable("FORGE_CONTROL_URL");
        if (!Uri.TryCreate(configuredUrl, UriKind.Absolute, out var endpoint) ||
            endpoint.Scheme != Uri.UriSchemeWss ||
            !string.IsNullOrEmpty(endpoint.UserInfo))
        {
            _controlStatus.Text = "قناة التحكم: غير مهيأة · اضبط FORGE_CONTROL_URL بصيغة wss://";
            return;
        }

        _controlChannel = new OutboundControlChannel(
            endpoint,
            async cancellationToken =>
                (await _credentialStore.LoadAsync(cancellationToken))?.AccessToken,
            RequestSessionApprovalAsync,
            ExecuteCommandAsync);
        _controlChannel.StatusChanged += ControlChannelOnStatusChanged;

        try
        {
            await _controlChannel.StartAsync(_formCancellation.Token);
        }
        catch (Exception ex)
        {
            _controlStatus.Text = "قناة التحكم: تعذّر التشغيل · " + ex.Message;
        }
    }

    private void ControlChannelOnStatusChanged(object? sender, ControlChannelStatusEventArgs e)
    {
        void Update()
        {
            _controlStatus.Text = $"قناة التحكم: {e.State} · {e.Message}";
            _controlStatus.ForeColor = e.State == ControlChannelState.Connected
                ? Color.FromArgb(120, 205, 145)
                : Color.FromArgb(190, 190, 200);
        }

        if (IsDisposed) return;
        if (InvokeRequired) BeginInvoke((Action)Update);
        else Update();
    }

    public Task<SessionGrant?> RequestSessionApprovalAsync(
        SessionRequest request,
        CancellationToken cancellationToken = default)
    {
        if (cancellationToken.IsCancellationRequested || IsDisposed)
            return Task.FromResult<SessionGrant?>(null);

        if (!InvokeRequired)
            return Task.FromResult(_authorization.RequestLocalApproval(request, this));

        var grant = (SessionGrant?)Invoke(new Func<SessionGrant?>(() =>
            _authorization.RequestLocalApproval(request, this)));
        return Task.FromResult(grant);
    }

    public Task<CommandExecutionResult> ExecuteCommandAsync(
        ControlEnvelope envelope,
        CancellationToken cancellationToken = default) =>
        _commandExecutor.ExecuteAsync(envelope, cancellationToken);
}
