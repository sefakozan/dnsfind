using System.Net;
using System.Net.Sockets;
using System.Text.Json;

namespace DnsFind;

internal static class Search
{
    private const int SearchCount = 40;
    private static readonly TimeSpan SearchBudget = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan LookupBudget = TimeSpan.FromMilliseconds(1500);
    private static readonly Dictionary<string, Series> Known = LoadCatalog();

    private static Dictionary<string, Series> LoadCatalog()
    {
        using var stream = typeof(Search).Assembly.GetManifestResourceStream("catalog.json")!;
        var catalog = JsonSerializer.Deserialize<Dictionary<string, string[]>>(stream)!;
        return catalog.Values.SelectMany(domains => domains).Select(Series.Parse).ToDictionary(series => series.Key);
    }

    internal static async Task<string?[]> FindAsync(string? input, NumberCache cache,
        Func<string, CancellationToken, Task<bool>> lookup)
    {
        IEnumerable<Series> series = input is null ? Known.Values : [Series.Parse(input)];
        return await Task.WhenAll(series.Select(item => FindSeriesAsync(item, cache, lookup)));
    }

    private static async Task<string?> FindSeriesAsync(Series series, NumberCache cache,
        Func<string, CancellationToken, Task<bool>> lookup)
    {
        using var budget = new CancellationTokenSource(SearchBudget);
        var legacy = Known.ContainsKey(series.Key) ? series.Key.Split('.')[0] : null;
        var highest = cache.LastNumber(series.Key, legacy);
        var start = Math.Max(series.First, highest);
        string? result = null;
        for (var number = start; number < start + SearchCount && number <= Series.MaxNumber; number++)
        {
            var domain = series.DomainAt(number);
            if (domain is null || budget.IsCancellationRequested) break;
            if (!await lookup(domain, budget.Token) || budget.IsCancellationRequested) continue;

            result = domain;
            if (number > highest)
            {
                cache.Save(series.Key, number);
                highest = number;
            }
        }
        return result;
    }

    internal static async Task<bool> ResolveAsync(string domain, CancellationToken stop)
    {
        using var query = CancellationTokenSource.CreateLinkedTokenSource(stop);
        query.CancelAfter(LookupBudget);
        try
        {
            return (await Dns.GetHostAddressesAsync(domain + ".", query.Token)).Length > 0;
        }
        catch (SocketException) { return false; }
        catch (OperationCanceledException) when (query.IsCancellationRequested) { return false; }
    }
}
