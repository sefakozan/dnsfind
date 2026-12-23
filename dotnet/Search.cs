using System.Net;
using System.Net.Sockets;
using System.Text.Json;

namespace DnsFind;

internal sealed record SearchResult(string Domain, string? Category);

internal static class Search
{
    private const int SearchCount = 40;
    private static readonly TimeSpan SearchBudget = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan LookupBudget = TimeSpan.FromMilliseconds(1500);
    private sealed record Target(Series Series, string? Category);
    private static readonly Dictionary<string, Target> Known = LoadCatalog();

    private static Dictionary<string, Target> LoadCatalog()
    {
        using var stream = typeof(Search).Assembly.GetManifestResourceStream("catalog.json")!;
        var catalog = JsonSerializer.Deserialize<Dictionary<string, string[]>>(stream)!;
        return catalog
            .SelectMany(group => group.Value.Select(domain => new Target(Series.Parse(domain), group.Key)))
            .ToDictionary(target => target.Series.Key);
    }

    internal static async Task<SearchResult[]> FindAsync(string? input, NumberCache cache,
        Func<string, CancellationToken, Task<bool>> lookup)
    {
        IEnumerable<Target> targets = input is null ? Known.Values : [new(Series.Parse(input), null)];
        var results = await Task.WhenAll(targets.Select(async target =>
        {
            var domain = await FindSeriesAsync(target.Series, cache, lookup);
            return domain is null ? null : new SearchResult(domain, target.Category);
        }));
        return results.OfType<SearchResult>().ToArray();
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
