using RedroForge.Companion.Security;

namespace RedroForge.Companion;

public sealed class MainForm : Form
{
    private readonly Label _status;
    private readonly Label _details;
    private readonly Button _stopButton;
    private readonly SessionAuthorizationService _authorization = new();

    public MainForm()
    {
        Text = "REDRO FORGE · Companion";
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(520, 360);
        Size = new Size(620, 420);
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

        _stopButton = new Button
        {
            Text = "إيقاف الجلسات وإغلاق Companion",
            Location = new Point(28, 310),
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
            Location = new Point(28, 370)
        };

        Controls.AddRange([header, subtitle, panel, _stopButton, footer]);
    }
}
