using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using Canopy.Interop;
using Canopy.Services;

namespace Canopy;

public partial class NotificationWindow : Window
{
    private static NotificationWindow? s_current;
    private static readonly Queue<(string Message, string? Title, string? Accent, string? Bg, Action? OnSnooze)> s_queue = new();

    /// <summary>Notifications waiting for the current one to close. UI thread only.</summary>
    public static int QueuedCount => s_queue.Count;

    private readonly DispatcherTimer _autoDismissTimer;
    private const double SnoozeExtraWidth = 100;
    private const double ShadowMargin = 40;
    private bool _isClosing;
    private bool _isHovered;
    private double _targetWidth = 380;
    private readonly TimeSpan _dismissDuration = TimeSpan.FromSeconds(6.0);
    private DateTime _dismissDueTime;
    private DateTime _hoverStartedUtc;
    private Storyboard? _countdownStoryboard;

    private readonly Action? _onSnooze;

    /// <param name="onSnooze">Adds a snooze button that runs this and closes the notification.</param>
    public NotificationWindow(string message, string? title = "Canopy Reminder", string? accentColorHex = null, string? bgColorHex = null, Action? onSnooze = null)
    {
        InitializeComponent();
        _onSnooze = onSnooze;

        string cleanMsg = (message ?? string.Empty).Trim();
        if (cleanMsg.StartsWith("Canopy Reminder: ", StringComparison.OrdinalIgnoreCase))
        {
            cleanMsg = cleanMsg.Substring("Canopy Reminder: ".Length).Trim();
        }
        else if (cleanMsg.StartsWith("Reminder: ", StringComparison.OrdinalIgnoreCase))
        {
            cleanMsg = cleanMsg.Substring("Reminder: ".Length).Trim();
        }
        if (string.IsNullOrWhiteSpace(cleanMsg))
        {
            cleanMsg = "Notification";
        }
        MessageText.Text = cleanMsg;

        string cleanTitle = string.IsNullOrWhiteSpace(title) ? "REMINDER" : title.Trim().ToUpperInvariant();
        TitleText.Text = cleanTitle;

        // Adaptive target width based on message length (clamped neatly)
        _targetWidth = Math.Clamp(340 + cleanMsg.Length * 2.8, 340, 520);
        if (onSnooze is not null)
        {
            SnoozeButton.Content = $"Snooze {ReminderSchedule.SnoozeTime.TotalMinutes:0} min";
            SnoozeButton.Visibility = Visibility.Visible;
            _targetWidth = Math.Min(_targetWidth + SnoozeExtraWidth, Width - ShadowMargin);
        }

        // Apply theme colors (active theme from Canopy)
        ApplyTheme(accentColorHex, bgColorHex);

        _autoDismissTimer = new DispatcherTimer
        {
            Interval = _dismissDuration
        };
        _autoDismissTimer.Tick += (_, _) =>
        {
            if (!_isHovered && !_isClosing)
            {
                DismissWithAnimation();
            }
        };
    }

    private void ApplyTheme(string? accentColorHex, string? bgColorHex)
    {
        Color accentColor = Color.FromRgb(116, 168, 108); // Canopy Forest default

        if (!string.IsNullOrWhiteSpace(accentColorHex))
        {
            try
            {
                accentColor = (Color)ColorConverter.ConvertFromString(accentColorHex.Trim());
            }
            catch (Exception ex) { DiagnosticsLog.Log($"[NotificationWindow] AccentColor convert error: {ex.Message}"); }
        }

        var accentBrush = new SolidColorBrush(accentColor);
        accentBrush.Freeze();

        var borderBrush = new SolidColorBrush(Color.FromArgb(90, accentColor.R, accentColor.G, accentColor.B));
        borderBrush.Freeze();

        var softBadgeBrush = new SolidColorBrush(Color.FromArgb(45, accentColor.R, accentColor.G, accentColor.B));
        softBadgeBrush.Freeze();

        var badgeBorderBrush = new SolidColorBrush(Color.FromArgb(110, accentColor.R, accentColor.G, accentColor.B));
        badgeBorderBrush.Freeze();

        NotificationPill.BorderBrush = borderBrush;
        PillShadow.Color = accentColor;
        IconBadge.Background = softBadgeBrush;
        IconBadge.BorderBrush = badgeBorderBrush;
        BellPath.Fill = accentBrush;
        SnoozeButton.Foreground = accentBrush;
        SnoozeButton.BorderBrush = badgeBorderBrush;
        TitleText.Foreground = accentBrush;
        CountdownBar.Background = accentBrush;

        if (!string.IsNullOrWhiteSpace(bgColorHex))
        {
            try
            {
                var bg = (Color)ColorConverter.ConvertFromString(bgColorHex.Trim());
                var bgBrush = new SolidColorBrush(Color.FromArgb(240, bg.R, bg.G, bg.B));
                bgBrush.Freeze();
                NotificationPill.Background = bgBrush;
            }
            catch (Exception ex) { DiagnosticsLog.Log($"[NotificationWindow] BgColor convert error: {ex.Message}"); }
        }
    }

    /// <summary>
    /// Displays a standalone, always-on-top raindrop -> pill capsule notification that drops down from
    /// the screen's top bezel and stays above active applications without stealing focus.
    /// Works across any monitor resolution, aspect ratio, or DPI scale.
    /// </summary>
    public static void ShowNotification(string message, string? title = "Canopy Reminder", string? accentColorHex = null, string? bgColorHex = null, Action? onSnooze = null)
    {
        if (string.IsNullOrWhiteSpace(message))
            return;

        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is null || dispatcher.HasShutdownStarted)
            return;

        dispatcher.BeginInvoke(() =>
        {
            s_queue.Enqueue((message, title, accentColorHex, bgColorHex, onSnooze));
            ShowNext();
        });
    }

    /// <summary>Shows one notification at a time so two reminders due together are both seen.</summary>
    private static void ShowNext()
    {
        while (s_current is null && s_queue.TryDequeue(out var next))
        {
            try
            {
                var win = new NotificationWindow(next.Message, next.Title, next.Accent, next.Bg, next.OnSnooze);
                s_current = win;
                win.Show();
            }
            catch (Exception ex)
            {
                s_current = null;
                DiagnosticsLog.Log($"[NotificationWindow] ShowNotification error: {ex}");
            }
        }
    }

    protected override void OnClosed(EventArgs e)
    {
        _autoDismissTimer.Stop();
        _countdownStoryboard?.Stop(this);
        if (ReferenceEquals(s_current, this))
        {
            s_current = null;
            _ = Dispatcher.BeginInvoke(ShowNext);
        }
        base.OnClosed(e);
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);

        IntPtr hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd == IntPtr.Zero) return;

        // Apply WS_EX_TOOLWINDOW and WS_EX_NOACTIVATE so notification never steals focus or taskbar slot
        long exStyle = Win32.GetWindowLongPtr(hwnd, Win32.GWL_EXSTYLE).ToInt64();
        exStyle |= Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE;
        _ = Win32.SetWindowLongPtr(hwnd, Win32.GWL_EXSTYLE, new IntPtr(exStyle));

        CenterAtTopBezel();

        // Reassert topmost so it reliably renders above ordinary application windows
        Win32.ReassertTopmost(hwnd);
    }

    private void OnWindowLoaded(object sender, RoutedEventArgs e)
    {
        CenterAtTopBezel();
        PlayRaindropToPillAnimation();
        // Match the countdown storyboard's 420ms begin offset so bar and timer finish together.
        TimeSpan total = _dismissDuration + TimeSpan.FromMilliseconds(420);
        _dismissDueTime = DateTime.UtcNow.Add(total);
        _autoDismissTimer.Interval = total;
        _autoDismissTimer.Start();
    }

    private void CenterAtTopBezel()
    {
        Win32.RECT monitor = Win32.GetPrimaryMonitorBounds();
        if (Win32.GetCursorPos(out Win32.POINT cursor))
        {
            IntPtr hMon = Win32.MonitorFromPoint(cursor, Win32.MONITOR_DEFAULTTONEAREST);
            var mi = new Win32.MONITORINFO { cbSize = Marshal.SizeOf<Win32.MONITORINFO>() };
            if (Win32.GetMonitorInfo(hMon, ref mi))
            {
                monitor = mi.rcMonitor;
            }
        }

        double scaleX = 1.0;
        double scaleY = 1.0;
        IntPtr hwnd = new WindowInteropHelper(this).Handle;
        if (hwnd != IntPtr.Zero)
        {
            uint dpi = Win32.GetDpiForWindow(hwnd);
            if (dpi > 0)
            {
                scaleX = dpi / 96.0;
                scaleY = dpi / 96.0;
            }
        }

        double monitorLeftDip = monitor.Left / scaleX;
        double monitorWidthDip = monitor.Width / scaleX;
        double monitorTopDip = monitor.Top / scaleY;

        Left = monitorLeftDip + ((monitorWidthDip - Width) / 2.0);
        Top = monitorTopDip;
    }

    private void PlayRaindropToPillAnimation()
    {
        var easeOut = new CubicEase { EasingMode = EasingMode.EaseOut };

        // 1. Drop down from bezel as a pure liquid bead (Y: -70 -> 14). Bell icon is 100% hidden.
        var dropAnim = new DoubleAnimation
        {
            From = -70,
            To = 14,
            Duration = TimeSpan.FromMilliseconds(440),
            EasingFunction = easeOut
        };
        PillTranslate.BeginAnimation(TranslateTransform.YProperty, dropAnim);

        // 2. Zero-pause momentum transfer: begins bloom midway through drop (at 200ms)
        var expandWidth = new DoubleAnimation
        {
            From = 48,
            To = _targetWidth,
            BeginTime = TimeSpan.FromMilliseconds(200),
            Duration = TimeSpan.FromMilliseconds(520),
            EasingFunction = easeOut
        };
        NotificationPill.BeginAnimation(WidthProperty, expandWidth);

        // 3. Reveal Bell Icon Badge & Content as pill reaches ~80% expansion (at 380ms)
        var iconFade = new DoubleAnimation
        {
            From = 0.0,
            To = 1.0,
            BeginTime = TimeSpan.FromMilliseconds(380),
            Duration = TimeSpan.FromMilliseconds(260),
            EasingFunction = easeOut
        };
        IconBadge.BeginAnimation(OpacityProperty, iconFade);

        var iconScaleAnim = new DoubleAnimation
        {
            From = 0.5,
            To = 1.0,
            BeginTime = TimeSpan.FromMilliseconds(380),
            Duration = TimeSpan.FromMilliseconds(300),
            EasingFunction = easeOut
        };
        IconScale.BeginAnimation(ScaleTransform.ScaleXProperty, iconScaleAnim);
        IconScale.BeginAnimation(ScaleTransform.ScaleYProperty, iconScaleAnim);

        var textFade = new DoubleAnimation
        {
            From = 0.0,
            To = 1.0,
            BeginTime = TimeSpan.FromMilliseconds(380),
            Duration = TimeSpan.FromMilliseconds(260),
            EasingFunction = easeOut
        };
        TextContainer.BeginAnimation(OpacityProperty, textFade);

        var btnFade = new DoubleAnimation
        {
            From = 0.0,
            To = 0.85,
            BeginTime = TimeSpan.FromMilliseconds(420),
            Duration = TimeSpan.FromMilliseconds(240),
            EasingFunction = easeOut
        };
        SnoozeButton.BeginAnimation(OpacityProperty, btnFade);
        DismissButton.BeginAnimation(OpacityProperty, btnFade);

        // 4. Smooth countdown bar shrinking across the bottom via controllable Storyboard
        var countdownAnim = new DoubleAnimation
        {
            From = _targetWidth,
            To = 0.0,
            BeginTime = TimeSpan.FromMilliseconds(420),
            Duration = _dismissDuration,
            FillBehavior = FillBehavior.HoldEnd
        };
        Storyboard.SetTarget(countdownAnim, CountdownBar);
        Storyboard.SetTargetProperty(countdownAnim, new PropertyPath(FrameworkElement.WidthProperty));

        _countdownStoryboard = new Storyboard();
        _countdownStoryboard.Children.Add(countdownAnim);
        _countdownStoryboard.Begin(this, isControllable: true);
    }

    /// <summary>
    /// Plays the exact symmetrical reverse animation:
    /// Content fades out -> Capsule width smoothly shrinks back into 48x48 centered circular bead -> Bead retracts up into bezel.
    /// Never turns into a rectangle.
    /// </summary>
    private void DismissWithAnimation()
    {
        if (_isClosing) return;
        _isClosing = true;
        _autoDismissTimer.Stop();
        _countdownStoryboard?.Stop(this);

        var easeOut = new CubicEase { EasingMode = EasingMode.EaseOut };
        var easeIn = new CubicEase { EasingMode = EasingMode.EaseIn };
        var easeInOut = new CubicEase { EasingMode = EasingMode.EaseInOut };

        // Step 1: Content, icon, and countdown fade out first (140ms)
        var fadeContent = new DoubleAnimation
        {
            To = 0.0,
            Duration = TimeSpan.FromMilliseconds(140),
            EasingFunction = easeOut
        };
        IconBadge.BeginAnimation(OpacityProperty, fadeContent);
        TextContainer.BeginAnimation(OpacityProperty, fadeContent);
        SnoozeButton.BeginAnimation(OpacityProperty, fadeContent);
        DismissButton.BeginAnimation(OpacityProperty, fadeContent);
        CountdownBar.BeginAnimation(OpacityProperty, fadeContent);

        // Step 2: Pill smoothly collapses width back to 48 (starts at 120ms)
        var collapseWidth = new DoubleAnimation
        {
            To = 48,
            BeginTime = TimeSpan.FromMilliseconds(120),
            Duration = TimeSpan.FromMilliseconds(360),
            EasingFunction = easeInOut
        };
        NotificationPill.BeginAnimation(WidthProperty, collapseWidth);

        // Step 3: Pure droplet bead retracts straight up into top bezel (starts at 460ms)
        var retractAnim = new DoubleAnimation
        {
            To = -70,
            BeginTime = TimeSpan.FromMilliseconds(460),
            Duration = TimeSpan.FromMilliseconds(340),
            EasingFunction = easeIn
        };

        retractAnim.Completed += (_, _) =>
        {
            try
            {
                Close();
            }
            catch (Exception ex) { DiagnosticsLog.Log($"[NotificationWindow] Close error: {ex.Message}"); }
        };

        PillTranslate.BeginAnimation(TranslateTransform.YProperty, retractAnim);
    }

    private void OnSnoozeClick(object sender, RoutedEventArgs e)
    {
        // The fade-out leaves the button clickable for a moment.
        if (_isClosing) return;
        _onSnooze?.Invoke();
        DismissWithAnimation();
    }

    private void OnDismissClick(object sender, RoutedEventArgs e)
    {
        DismissWithAnimation();
    }

    private void OnMouseEnterPill(object sender, MouseEventArgs e)
    {
        if (!_isHovered)
        {
            _isHovered = true;
            _hoverStartedUtc = DateTime.UtcNow;
        }
        _autoDismissTimer.Stop();
        _countdownStoryboard?.Pause(this);
    }

    private void OnMouseLeavePill(object sender, MouseEventArgs e)
    {
        if (_isHovered && _hoverStartedUtc != default)
        {
            _dismissDueTime += DateTime.UtcNow - _hoverStartedUtc;
            _hoverStartedUtc = default;
        }
        _isHovered = false;
        if (!_isClosing)
        {
            _countdownStoryboard?.Resume(this);
            // Resume with at least 2.5 seconds grace
            double remainingSeconds = Math.Max(2.5, (_dismissDueTime - DateTime.UtcNow).TotalSeconds);
            _autoDismissTimer.Interval = TimeSpan.FromSeconds(remainingSeconds);
            _autoDismissTimer.Start();
        }
    }
}
