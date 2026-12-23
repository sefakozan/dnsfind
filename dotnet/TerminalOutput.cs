using System.Runtime.InteropServices;

namespace DnsFind;

internal enum TerminalMode { Plain, Hyperlinks, VisibleUrls }

internal static class TerminalOutput
{
    private static readonly (string Category, string Title)[] Groups =
        [("film", "Film/Dizi"), ("spor", "Canlı Maç")];
    private const string Reset = "\u001b[0m";
    private const string OscStart = "\u001b]8;;";
    private const string OscEnd = "\u001b\\";
    private const int StdOutputHandle = -11;
    private const int StdErrorHandle = -12;
    private const uint ProcessedOutput = 0x0001;
    private const uint VirtualTerminalProcessing = 0x0004;

    private static bool IsInteractive => !Console.IsOutputRedirected &&
        Environment.GetEnvironmentVariable("TERM") != "dumb";

    internal static async Task<SearchResult[]> WithSearchStatusAsync(
        Func<Task<SearchResult[]>> search, TextWriter error, TerminalMode? mode)
    {
        if (mode == TerminalMode.Plain || (mode is null && (!IsInteractive || Console.IsErrorRedirected)))
            return await search();

        const string label = "Aranıyor";
        const string frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
        var handle = OperatingSystem.IsWindows() && !Console.IsErrorRedirected ? GetStdHandle(StdErrorHandle) : 0;
        var wantsColor = string.IsNullOrEmpty(Environment.GetEnvironmentVariable("NO_COLOR"));
        uint originalMode = 0;
        var restoreMode = wantsColor && handle != 0 && TryEnableVirtualTerminal(handle, out originalMode);
        var color = wantsColor && (handle == 0 || restoreMode);
        var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(100));
        var animation = AnimateAsync();
        try
        {
            return await search();
        }
        finally
        {
            timer.Dispose();
            try
            {
                await animation;
                WriteFrame("\r" + new string(' ', label.Length + 2) + "\r");
            }
            finally
            {
                if (restoreMode) SetConsoleMode(handle, originalMode);
            }
        }

        async Task AnimateAsync()
        {
            var index = 0;
            do
            {
                var frame = frames[index] + " " + label;
                WriteFrame("\r" + (color ? "\u001b[90m" + frame + Reset : frame));
                index = (index + 1) % frames.Length;
            }
            while (await timer.WaitForNextTickAsync());
        }

        void WriteFrame(string frame)
        {
            if (handle != 0 && WriteConsoleW(handle, frame, (uint)frame.Length, out _, 0)) return;
            error.Write(frame);
            error.Flush();
        }
    }

    internal static async Task WriteAsync(SearchResult[] results, TextWriter output, TerminalMode? mode)
    {
        if (mode.HasValue)
        {
            await output.WriteAsync(Format(results, mode.Value));
            return;
        }

        if (!IsInteractive)
        {
            await output.WriteAsync(Format(results, TerminalMode.Plain));
            return;
        }

        var terminal = Environment.GetEnvironmentVariable("TERM_PROGRAM") == "Apple_Terminal"
            ? TerminalMode.VisibleUrls : TerminalMode.Hyperlinks;
        if (!OperatingSystem.IsWindows())
        {
            await output.WriteAsync(Format(results, terminal));
            return;
        }

        var handle = GetStdHandle(StdOutputHandle);
        if (!TryEnableVirtualTerminal(handle, out var originalMode))
        {
            await output.WriteAsync(Format(results, TerminalMode.Plain));
            return;
        }
        try
        {
            // Write UTF-16 directly so Turkish headings render with any console code page.
            var text = Format(results, terminal).Replace("\n", "\r\n", StringComparison.Ordinal);
            if (!WriteConsoleW(handle, text, (uint)text.Length, out _, 0))
                await output.WriteAsync(Format(results, TerminalMode.Plain));
        }
        finally
        {
            SetConsoleMode(handle, originalMode);
        }
    }

    private static bool TryEnableVirtualTerminal(nint handle, out uint originalMode) =>
        GetConsoleMode(handle, out originalMode) &&
        SetConsoleMode(handle, originalMode | ProcessedOutput | VirtualTerminalProcessing);

    private static string Format(SearchResult[] results, TerminalMode mode)
    {
        const string line = "\n";
        if (mode == TerminalMode.Plain)
            return string.Join(line, results.Select(result => result.Domain)) + line;

        var sections = new List<string>();
        foreach (var (category, title) in Groups)
        {
            var domains = results.Where(result => result.Category == category).ToArray();
            if (domains.Length == 0) continue;
            var heading = "\u001b[1m" + title + Reset;
            sections.Add(heading + line + string.Join(line, domains.Select(result => "- " + Link(result.Domain))));
        }
        var single = results.Where(result => result.Category is null).Select(result => Link(result.Domain)).ToArray();
        if (single.Length > 0) sections.Add(string.Join(line, single));
        return line + string.Join(line + line, sections) + line + line;

        string Link(string domain)
        {
            var url = "https://" + domain;
            return mode == TerminalMode.VisibleUrls ? url :
                OscStart + url + OscEnd + "\u001b[4m" + url + Reset + OscStart + OscEnd;
        }
    }

    [DllImport("kernel32.dll", ExactSpelling = true)]
    private static extern nint GetStdHandle(int handle);

    [DllImport("kernel32.dll", ExactSpelling = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetConsoleMode(nint handle, out uint mode);

    [DllImport("kernel32.dll", ExactSpelling = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetConsoleMode(nint handle, uint mode);

    [DllImport("kernel32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool WriteConsoleW(nint handle, string buffer, uint length, out uint written, nint reserved);
}
