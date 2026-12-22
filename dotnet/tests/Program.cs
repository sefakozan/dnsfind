using DnsFind;

var hits = new HashSet<string>((Environment.GetEnvironmentVariable("DNSFIND_TEST_HITS") ?? "").Split(','));
var log = Environment.GetEnvironmentVariable("DNSFIND_TEST_TRACE")!;
return await Command.RunAsync(args, NumberCache.GetDirectory(), (domain, _) =>
{
    File.AppendAllText(log, domain + "\n");
    return Task.FromResult(hits.Contains(domain));
}, Console.Out, Console.Error);
