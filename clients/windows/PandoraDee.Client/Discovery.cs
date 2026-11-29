// Finding home hosts on the house's network (host/discovery.cjs): one small question to UDP port 47741, and each
// host answers with where it is and who lives there (names only).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;

namespace PandoraDee.Client
{
    public sealed class FoundHost
    {
        public string Address { get; set; }
        public int Port { get; set; }
        public string Name { get; set; }
        public string Version { get; set; }
        public List<(string id, string name)> Residents { get; set; } = new List<(string, string)>();
        public string Url => $"http://{(Address.Contains(":") ? "[" + Address + "]" : Address)}:{Port}";
        public string Label => $"{Name}  ·  {(Address == "127.0.0.1" ? "this computer" : Address)}:{Port}" + (Residents.Count > 1 ? $"  ·  {Residents.Count} residents" : "");
    }

    public static class Discovery
    {
        public const int Port = 47741;
        const string Ask = "pandora-dee-host?";

        /// <summary>Ask the network and this computer; collect the answers for waitMs.</summary>
        public static async Task<List<FoundHost>> Find(int waitMs = 1500, int port = Port)
        {
            var found = new Dictionary<string, FoundHost>();
            using (var udp = new UdpClient(new IPEndPoint(IPAddress.Any, 0)))
            {
                udp.EnableBroadcast = true;
                // Windows: a question to a port where nothing listens would otherwise end the next receive (WSAECONNRESET)
                try { udp.Client.IOControl(-1744830452 /* SIO_UDP_CONNRESET */, new byte[] { 0, 0, 0, 0 }, null); } catch { /* not Windows */ }
                var ask = Encoding.UTF8.GetBytes(Ask);
                foreach (var to in Targets()) { try { await udp.SendAsync(ask, ask.Length, new IPEndPoint(to, port)).ConfigureAwait(false); } catch { /* that one can't be reached */ } }
                var end = DateTime.UtcNow.AddMilliseconds(waitMs);
                while (true)
                {
                    var left = end - DateTime.UtcNow;
                    if (left <= TimeSpan.Zero) break;
                    var got = udp.ReceiveAsync();
                    if (await Task.WhenAny(got, Task.Delay(left)).ConfigureAwait(false) != got) break;
                    UdpReceiveResult r;
                    try { r = got.Result; } catch { continue; }
                    object o; try { o = Json.Parse(Encoding.UTF8.GetString(r.Buffer)); } catch { continue; }
                    if (J.Str(o, "app") != "pandora-dee-host") continue;
                    var h = new FoundHost
                    {
                        Address = r.RemoteEndPoint.Address.ToString(), Port = (int)J.Num(o, "port", 8741), Name = J.Str(o, "name", "a home host"), Version = J.Str(o, "version"),
                        Residents = J.List(o, "residents").Select(x => (J.Str(x, "id"), J.Str(x, "name"))).Where(x => x.Item1 != null).ToList(),
                    };
                    found[h.Url] = h;
                }
            }
            return found.Values.OrderBy(h => h.Address == "127.0.0.1" ? 0 : 1).ThenBy(h => h.Name).ToList();
        }

        /// <summary>Where to ask: this computer, the broadcast address, and each IPv4 network's own broadcast address.</summary>
        static IEnumerable<IPAddress> Targets()
        {
            yield return IPAddress.Loopback;
            yield return IPAddress.Broadcast;
            foreach (var ni in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != System.Net.NetworkInformation.OperationalStatus.Up) continue;
                foreach (var u in ni.GetIPProperties().UnicastAddresses)
                {
                    if (u.Address.AddressFamily != AddressFamily.InterNetwork || u.IPv4Mask == null || IPAddress.IsLoopback(u.Address)) continue;
                    var a = u.Address.GetAddressBytes(); var m = u.IPv4Mask.GetAddressBytes();
                    if (m.All(b => b == 0)) continue;
                    yield return new IPAddress(a.Select((b, i) => (byte)(b | ~m[i])).ToArray());
                }
            }
        }
    }
}
