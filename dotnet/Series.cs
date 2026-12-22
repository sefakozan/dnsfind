using System.Globalization;
using System.Text.RegularExpressions;

namespace DnsFind;

internal sealed record Series(string Prefix, string Suffix, long First, int Width)
{
    internal const long MaxNumber = 999_999_999_999;
    private static readonly Regex Label = new(@"\A[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\z");
    private static readonly Regex Number = new(@"[0-9]+\z");

    internal string Key => $"{Prefix}.{Suffix}";

    internal static Series Parse(string input)
    {
        var domain = input.ToLowerInvariant();
        if (domain.EndsWith('.')) domain = domain[..^1];
        var labels = domain.Split('.');
        if (domain.Length > 253 || labels.Length < 2 || labels.Any(label => !Label.IsMatch(label)) ||
            labels[^1][0] is < 'a' or > 'z')
            throw new ArgumentException("Tam bir alan adı girin. Örnek dnsfind mynet34.com");

        var hasWww = labels.Length > 2 && labels[0] == "www";
        var labelIndex = hasWww ? 1 : 0;
        var label = labels[labelIndex];
        var suffix = string.Join('.', labels[(labelIndex + 1)..]);
        var digits = Number.Match(label).Value;
        var stem = label[..(label.Length - digits.Length)];
        var prefix = hasWww ? "www." + stem : stem;
        if (digits.Length > 12 || stem.Length == 63 || prefix.Length + suffix.Length + 2 > 253)
            throw new ArgumentException("Bu alan adından numaralı bir seri oluşturulamıyor.");

        var first = digits.Length == 0 ? 1 : long.Parse(digits, CultureInfo.InvariantCulture);
        return new Series(prefix, suffix, first, digits.Length);
    }

    internal string? DomainAt(long number)
    {
        var label = Prefix + number.ToString(CultureInfo.InvariantCulture).PadLeft(Width, '0');
        var domain = $"{label}.{Suffix}";
        var labelLength = label.StartsWith("www.") ? label.Length - 4 : label.Length;
        return labelLength <= 63 && domain.Length <= 253 ? domain : null;
    }
}
