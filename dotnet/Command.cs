namespace DnsFind;

internal static class Command
{
    internal static async Task<int> RunAsync(string[] args, string root,
        Func<string, CancellationToken, Task<bool>> lookup, TextWriter output, TextWriter error)
    {
        try
        {
            if (args.Length > 1) throw new ArgumentException("Kullanım dnsfind [FQDN]");
            var results = await Search.FindAsync(args.FirstOrDefault(), new NumberCache(root), lookup);
            foreach (var domain in results.OfType<string>()) await output.WriteLineAsync(domain);
            if (results.Any(domain => domain is not null)) return 0;

            await error.WriteLineAsync("DNS kaydı bulunamadı.");
            return 1;
        }
        catch (Exception exception) when (exception is ArgumentException or IOException or UnauthorizedAccessException)
        {
            await error.WriteLineAsync(exception.Message);
            return 1;
        }
    }
}
