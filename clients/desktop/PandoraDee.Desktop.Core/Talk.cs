// Pairing and talking, the same for the window and for its command line (Setup's pairing, and the checks CI runs
// against a test host): a profile's host, its key, and a turn followed to its end.
using System;
using System.Threading;
using System.Threading.Tasks;
using PandoraDee.Client;

namespace PandoraDee.Desktop
{
    public static class Talk
    {
        /// <summary>How a client is made (tests put a stand-in host here).</summary>
        public static Func<string, string, string, HostClient> NewClient = (host, resident, token) => new HostClient(host, resident, token);

        /// <summary>A client for this profile's host and resident, carrying its key; null when it isn't paired.</summary>
        public static HostClient Connect(Profile p)
        {
            if (string.IsNullOrEmpty(p.Host)) return null;
            var token = KeyStore.Load(p);
            if (string.IsNullOrEmpty(token)) return null;
            var c = NewClient(p.Host, p.Resident, token);
            // her host's other addresses (the tailnet's, away from home): kept with the profile, and learned again on hello
            c.AddAddresses(p.Addresses);
            c.AddressesLearned += list => { lock (p) { p.Addresses = list; try { p.Save(); } catch { /* kept for this run */ } } };
            return c;
        }

        /// <summary>
        /// Pair this profile with her host using the PIN it shows, and keep the key. Asks who she is first, so the
        /// profile knows her name. Returns where the key was kept.
        /// </summary>
        public static async Task<string> Pair(Profile p, string host, string resident, string pin, string device = null, CancellationToken ct = default)
        {
            using (var c = NewClient(host, resident, null))
            {
                var hello = await c.Hello(ct).ConfigureAwait(false);
                await c.Pair(pin, string.IsNullOrEmpty(device) ? Profile.DefaultDevice() : device, ct).ConfigureAwait(false);
                if (p.KeyIn != "") KeyStore.Forget(p);
                p.Host = c.BaseUrl; p.Resident = c.Resident; p.ResidentName = hello.name ?? hello.id ?? ""; p.Device = string.IsNullOrEmpty(device) ? Profile.DefaultDevice() : device;
                var where = KeyStore.Save(p, c.Token);
                p.Save();
                return where;
            }
        }

        /// <summary>This device unpairs itself (its key stops working on the host) and forgets its key here.</summary>
        public static async Task Unpair(Profile p, CancellationToken ct = default)
        {
            using (var c = Connect(p))
            {
                if (c != null) { try { await c.Unpair(ct).ConfigureAwait(false); } catch (HostException e) when (e.Status == 401 || e.Status == 0) { /* gone already, or unreachable: forget it here all the same */ } }
            }
            KeyStore.Forget(p); p.LastChat = ""; p.Save();
        }

        /// <summary>Follow a turn to its end, asking the way an old device does (a long poll): onStep hears each new step.</summary>
        public static async Task<Turn> Follow(HostClient c, Turn t, Action<Turn> onStep = null, CancellationToken ct = default)
        {
            var seen = t.Steps;
            while (t.Running)
            {
                ct.ThrowIfCancellationRequested();
                t = await c.TurnNow(t.Id, 25000, seen, ct).ConfigureAwait(false);
                if (t.Steps != seen) { seen = t.Steps; onStep?.Invoke(t); }
            }
            return t;
        }
    }
}
