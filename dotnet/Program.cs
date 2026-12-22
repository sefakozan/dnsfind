using DnsFind;

return await Command.RunAsync(args, NumberCache.GetDirectory(), Search.ResolveAsync,
    Console.Out, Console.Error);
