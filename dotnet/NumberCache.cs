using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace DnsFind;

internal sealed class NumberCache(string root)
{
    internal static string GetDirectory()
    {
        var xdg = Environment.GetEnvironmentVariable("XDG_CACHE_HOME");
        if (Path.IsPathFullyQualified(xdg ?? "")) return Path.Combine(xdg!, "dnsfind");
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (OperatingSystem.IsMacOS()) return Path.Combine(home, "Library", "Caches", "dnsfind");
        var local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
        if (OperatingSystem.IsWindows() && Path.IsPathFullyQualified(local ?? ""))
            return Path.Combine(local!, "dnsfind");
        return Path.Combine(home, ".cache", "dnsfind");
    }

    private string SeriesDirectory(string key) =>
        Path.Combine(root, "series", Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key))));

    internal long LastNumber(string key, string? legacyName)
    {
        long highest = -1;
        try
        {
            foreach (var file in Directory.EnumerateFiles(SeriesDirectory(key)))
                Include(Path.GetFileName(file));
        }
        catch (DirectoryNotFoundException) { }

        if (legacyName is not null)
        {
            try
            {
                foreach (var line in File.ReadLines(Path.Combine(root, legacyName + ".txt")))
                    Include(line);
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
        }
        return highest;

        void Include(string value)
        {
            if (value.Length is > 0 and <= 12 && value.All(char.IsAsciiDigit) &&
                long.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var number))
                highest = Math.Max(highest, number);
        }
    }

    internal void Save(string key, long number)
    {
        var directory = SeriesDirectory(key);
        Directory.CreateDirectory(directory);
        // A separate marker for each success keeps concurrent writers independent.
        using var marker = File.OpenHandle(Path.Combine(directory, number.ToString(CultureInfo.InvariantCulture)),
            FileMode.OpenOrCreate, FileAccess.Write, FileShare.ReadWrite);
    }
}
