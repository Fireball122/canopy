namespace Canopy.Interop;

/// <summary>Encoded artwork image (PNG/JPEG/...) as provided by the media session.</summary>
public sealed record ArtworkImage(byte[] Bytes, string Mime);

/// <summary>
/// Decides when the cover has to be read again. Players publish the new title first and the cover a
/// moment later, so for a few polls after a track change "no cover" or "still the old cover" is not final.
/// </summary>
internal sealed class ArtworkTracker
{
    internal const int MaxAttempts = 6;

    private string? _settledKey;
    private string? _pendingKey;
    private int _attempts;
    private ArtworkImage? _image;
    private long _version;
    private long _counter;

    /// <summary>Read by the WebView resource handler on another thread.</summary>
    public ArtworkImage? Image => Volatile.Read(ref _image);

    /// <summary>Zero means "no artwork"; every new image gets a fresh id so the browser refetches it.</summary>
    public long Version => Volatile.Read(ref _version);

    public bool NeedsRead(string trackKey) => !string.Equals(trackKey, _settledKey, StringComparison.Ordinal);

    public void Report(string trackKey, ArtworkImage? image, bool timedOut)
    {
        if (!string.Equals(trackKey, _pendingKey, StringComparison.Ordinal))
        {
            _pendingKey = trackKey;
            _attempts = 0;
        }

        ArtworkImage? shown = Image;
        bool sameAsShown = image is not null && shown is not null && image.Bytes.AsSpan().SequenceEqual(shown.Bytes);
        bool lastAttempt = ++_attempts >= MaxAttempts;
        if ((image is not null && !sameAsShown) || lastAttempt)
            _settledKey = trackKey;

        // A slow read keeps what is shown until the attempts run out.
        if (sameAsShown || (timedOut && !lastAttempt))
            return;

        Volatile.Write(ref _image, image);
        Volatile.Write(ref _version, image is null ? 0 : ++_counter);
    }
}
