using System.Reflection;

namespace DnsFind;

internal static class Command
{
    internal static async Task<int> RunAsync(string[] args, string root,
        Func<string, CancellationToken, Task<bool>> lookup, TextWriter output, TextWriter error, TerminalMode? terminal = null)
    {
        try
        {
            if (args.Length > 1) throw new ArgumentException("Kullanım dnsfind [FQDN]");
            if (args is ["-v"] or ["--version"])
            {
                var version = typeof(Command).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()!
                    .InformationalVersion;
                await output.WriteLineAsync(version.Split('+', 2)[0]);
                return 0;
            }

            var results = await TerminalOutput.WithSearchStatusAsync(
                () => Search.FindAsync(args.FirstOrDefault(), new NumberCache(root), lookup), error, terminal);
            if (results.Length > 0)
            {
                await TerminalOutput.WriteAsync(results, output, terminal);
                return 0;
            }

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
