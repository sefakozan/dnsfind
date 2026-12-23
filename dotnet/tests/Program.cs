using DnsFind;

var hits = new HashSet<string>((Environment.GetEnvironmentVariable("DNSFIND_TEST_HITS") ?? "").Split(','));
var log = Environment.GetEnvironmentVariable("DNSFIND_TEST_TRACE")!;
int.TryParse(Environment.GetEnvironmentVariable("DNSFIND_TEST_DELAY_MS"), out var delay);
TerminalMode? terminal = Environment.GetEnvironmentVariable("DNSFIND_TEST_TERMINAL") switch
{
    "osc8" => TerminalMode.Hyperlinks,
    "apple" => TerminalMode.VisibleUrls,
    _ => null
};
return await Command.RunAsync(args, NumberCache.GetDirectory(), async (domain, _) =>
{
    var wait = Interlocked.Exchange(ref delay, 0);
    if (wait > 0) await Task.Delay(wait);
    File.AppendAllText(log, domain + "\n");
    return hits.Contains(domain);
}, Console.Out, Console.Error, terminal);
